import { ArtifactDownloadChip } from "@/components/ui/ArtifactDownloadChip";
import {
  faBug,
  faBullseye,
  faCheck,
  faFolderTree,
  faListUl,
  faThumbsDown as faThumbsDownSolid,
  faThumbsUp as faThumbsUpSolid,
} from "@fortawesome/free-solid-svg-icons";
import {
  faThumbsDown,
  faThumbsUp,
  faCopy,
} from "@fortawesome/free-regular-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { Button } from "@/components/ui/Button";
import SmartText from "@/components/ui/LazySmartText";
import {
  type ApiError,
  type ChaMessageType,
  type Document,
  type MessageType,
  type ModelListResponse,
} from "@/types";
import { useSidebar, type SidebarContent } from "./DynamicSidebarProvider";
import { useClipboard } from "@/hooks/useClipboard";
import { useState } from "react";
import { FeedbackEnum, useSendFeedback } from "@/services/useSendFeedback";
import { postStream, type StreamEvent } from "@/services/streaming";
import { useSmoothStream } from "@/hooks/useSmoothStream";
import { useParams } from "react-router-dom";
import { SendFeedbackDialog } from "./SendFeedbackDialog";
import { useQueryClient } from "@tanstack/react-query";
import { QUERY_KEYS } from "@/services/keys";
import { toast } from "sonner";
import { handleApiError } from "@/utilities/helpers";
import { getRenderableDocuments } from "@/utilities/messageDocuments";
import { useListModels } from "@/services/useListModels";
import { resolveCustomModelDisplayName } from "@/utilities/modelSelection";
import { resolveLlmTypeLabel } from "@/utilities/modelLabel";
import {
  buildHallucinationCopyText,
  hallucinationHeading,
} from "@/utilities/buildHallucinationCopyText";
import {
  AGENT_STEPS_ENABLED,
  ANSWERED_BY_ENABLED,
  REPORT_BUG_ENABLED,
  SANDBOX_EXPLORER_ENABLED,
  TRACE_BUTTON_ENABLED,
} from "@/utilities/features";
import { isPersistedId } from "@/services/useReportBug";
import { ReportBugDialog } from "./ReportBugDialog";
import { openBugReport } from "@/observability/reportReplay";
import { messageTurnTotalS } from "@/utilities/agentSteps";

type Hallucination = NonNullable<MessageType["hallucination"]>;

function getSelectedModelLabel(
  message: MessageType,
  models?: ModelListResponse,
): string | null {
  if (message.request_input?.custom_model_id) {
    return (
      message.metadata?.prompts?.custom_model_display_name ||
      resolveCustomModelDisplayName(
        message.request_input.custom_model_id,
        models,
      )
    );
  }
  if (message.request_input?.llm_type) {
    return resolveLlmTypeLabel(message.request_input.llm_type, models);
  }
  return null;
}

function getFallbackModelLabel(
  message: MessageType,
  models?: ModelListResponse,
): string {
  const resolved = message.metadata?.prompts?.agentic_llm_resolved;
  if (resolved) {
    return resolveLlmTypeLabel(resolved, models);
  }
  return (
    models?.platform.find((model) => model.llm_type === "fallback")
      ?.display_name ||
    message.metadata?.generated_model_name ||
    "Fallback"
  );
}

/**
 * "My Claude failed: 400: `temperature` is deprecated…": why the user's custom
 * model did not answer, named by the label the user gave it, as "Answered by"
 * names it. Null without a stored reason or when the turn did not use a custom
 * model: a platform model's provider text is not for users.
 */
export function fallbackReasonText(message: MessageType): string | null {
  if (!message.request_input?.custom_model_id) return null;
  const prompts = message.metadata?.prompts;
  const reason = prompts?.fallback_reason?.trim();
  if (!reason) return null;
  const failed = prompts?.custom_model_display_name || prompts?.custom_model_name || "The selected model";
  return `${failed} failed: ${reason}`;
}

function getAnsweredByLabel(
  message: MessageType,
  models?: ModelListResponse,
): string | null {
  const usedFallback = message.metadata?.prompts?.used_fallback_llm;

  if (usedFallback === true) {
    return getFallbackModelLabel(message, models);
  }

  const selected = getSelectedModelLabel(message, models);
  if (usedFallback === false) {
    return selected;
  }

  if (
    message.metadata?.latencies?.fallback_latency &&
    !message.metadata?.latencies?.base_generation_latency
  ) {
    return getFallbackModelLabel(message, models);
  }

  return selected;
}

type MessageFooterProps = {
  message: MessageType;
  /**
   * The answer shows its own sources list (FEATURE_INLINE_CITATIONS): no
   * Sources button and no "without sources" line here.
   */
  hideSources?: boolean;
};

export const MessageFooter = ({ message, hideSources = false }: MessageFooterProps) => {
  const { conversationId } = useParams();
  const queryClient = useQueryClient();
  const { data: models } = useListModels();
  const { copyToClipboard, isCopied } = useClipboard();
  const {
    copyToClipboard: copyToClipboardHallucination,
    isCopied: isHallucCopied,
  } = useClipboard();
  const {
    openDynamicSidebar,
    closeDynamicSidebar,
    isOpenDynamicSidebar,
    content,
  } = useSidebar();
  const [wasCopied, setWasCopied] = useState(message?.was_copied);

  const [isThumbsUp, setIsThumbsUp] = useState(
    message?.feedback === FeedbackEnum.GOOD,
  );
  const [isThumbsDown, setIsThumbsDown] = useState(
    message?.feedback === FeedbackEnum.BAD,
  );

  const [isSendFeedbackDialogOpen, setIsSendFeedbackDialogOpen] =
    useState(false);
  const [isReportBugDialogOpen, setIsReportBugDialogOpen] = useState(false);

  const { mutate: sendFeedback } = useSendFeedback();

  // Hallucination feedback local state
  const [hallucWasCopied, setHallucWasCopied] = useState(
    message?.hallucination?.was_copied,
  );
  const [hallucIsThumbsUp, setHallucIsThumbsUp] = useState(
    message?.hallucination?.feedback === FeedbackEnum.GOOD,
  );
  const [hallucIsThumbsDown, setHallucIsThumbsDown] = useState(
    message?.hallucination?.feedback === FeedbackEnum.BAD,
  );
  const [isHallucSendFeedbackDialogOpen, setIsHallucSendFeedbackDialogOpen] =
    useState(false);

  const handleLike = () => {
    if (!isThumbsUp) {
      setIsThumbsUp(true);
      setIsThumbsDown(false);
      sendFeedback({
        messageId: message?.id,
        conversationId,
        feedback: FeedbackEnum.GOOD,
      });
      if (conversationId && message?.id) {
        queryClient.setQueryData<ChaMessageType>(
          [QUERY_KEYS.conversation, conversationId],
          (old) => {
            if (!old || !old.messages?.length) return old;
            const newMessages = old.messages.map((m) => {
              if (m.id !== message.id) return m as MessageType;
              return {
                ...(m as MessageType),
                feedback: FeedbackEnum.GOOD,
                feedback_reason: null,
              } as MessageType;
            });
            return { ...old, messages: newMessages };
          },
        );
      }
    }
  };

  const handleDislike = () => {
    if (!isThumbsDown) {
      setIsSendFeedbackDialogOpen(true);
    }
  };

  const handleCopy = () => {
    copyToClipboard(message.output);

    if (!wasCopied && isPersistedId(message?.id)) {
      sendFeedback({
        messageId: message?.id,
        conversationId,
        was_copied: true,
      });
      setWasCopied(true);
      if (conversationId && message?.id) {
        queryClient.setQueryData<ChaMessageType>(
          [QUERY_KEYS.conversation, conversationId],
          (old) => {
            if (!old || !old.messages?.length) return old;
            const newMessages = old.messages.map((m) => {
              if (m.id !== message.id) return m as MessageType;
              return {
                ...(m as MessageType),
                was_copied: true,
              } as MessageType;
            });
            return { ...old, messages: newMessages };
          },
        );
      }
    }
  };

  const [hallucinationRaw, setHallucinationRaw] = useState<string>(
    message?.hallucination?.reason ?? "",
  );
  const [isHallucinationStreaming, setIsHallucinationStreaming] =
    useState(false);
  const [hallucinationStatus, setHallucinationStatus] = useState<string>("");
  const [hallucinationSources, setHallucinationSources] = useState<Document[]>(
    message?.hallucination?.top_k_retrieved_docs ?? [],
  );
  const [hallucinationLabel, setHallucinationLabel] = useState<number | null>(
    typeof message?.hallucination?.label === "number"
      ? message?.hallucination?.label
      : null,
  );
  const [rewrittenQuery, setRewrittenQuery] = useState<string>(
    message?.hallucination?.rewritten_question ?? "",
  );
  const [alternativeRaw, setAlternativeRaw] = useState<string>(
    message?.hallucination?.final_answer ?? "",
  );

  const hallucinationDisplay = useSmoothStream(
    hallucinationRaw,
    isHallucinationStreaming,
    { ratePerSecond: 100, chunkSize: 1 },
    `${conversationId ?? ""}:${message?.id ?? ""}:hallucination`,
  );
  const alternativeDisplay = useSmoothStream(
    alternativeRaw,
    isHallucinationStreaming,
    { ratePerSecond: 100, chunkSize: 1 },
    `${conversationId ?? ""}:${message?.id ?? ""}:hallucination:alt`,
  );

  // Mirror what the panel renders so the copy button never copies an empty
  // string. The old button copied only `alternativeRaw`, which is populated
  // only when a hallucination is flagged, so the common "no hallucination"
  // result copied "" while still flashing a checkmark.
  const hallucinationCopyText = buildHallucinationCopyText({
    label: hallucinationLabel,
    reason: hallucinationRaw,
    rewrittenQuery,
    alternativeAnswer: alternativeRaw,
  });

  const handleHallucinationDetect = async () => {
    if (!conversationId || !message?.id) return;
    setHallucinationRaw("");
    setHallucinationStatus("");
    setHallucinationLabel(null);
    setRewrittenQuery("");
    setAlternativeRaw("");
    setIsHallucinationStreaming(true);
    try {
      await postStream({
        url: `/conversations/${conversationId}/messages/${message.id}/stream-hallucination`,
        payload: {},
        onEvent: (evt: StreamEvent) => {
          const streamEvt = evt as {
            type?: string;
            content?: unknown;
            answer?: unknown;
            documents?: unknown;
            label?: unknown;
            reason?: unknown;
            rewritten_query?: unknown;
            rewritten_question?: unknown;
            top_k_retrieved_docs?: unknown;
          };
          // Stream tokens
          if (streamEvt?.type === "token" && typeof streamEvt.content === "string") {
            // Alternative answer streams as tokens
            setAlternativeRaw((prev) => prev + streamEvt.content);
            return;
          }

          if (streamEvt?.type === "status" && typeof streamEvt.content === "string") {
            // Replace current status with the latest one
            setHallucinationStatus(streamEvt.content);
            return;
          }

          if (streamEvt?.type === "label" && streamEvt?.content !== undefined) {
            const parsed =
              typeof streamEvt.content === "number"
                ? streamEvt.content
                : Number(streamEvt.content);
            if (!Number.isNaN(parsed)) {
              setHallucinationLabel(parsed);
            }
            return;
          }

          if (streamEvt?.type === "reason" && typeof streamEvt.content === "string") {
            setHallucinationRaw(streamEvt.content);
            return;
          }

          if (
            streamEvt?.type === "rewritten_question" &&
            typeof streamEvt.content === "string"
          ) {
            setRewrittenQuery(streamEvt.content);
            return;
          }

          if (streamEvt?.type === "final") {
            const finalText =
              typeof streamEvt?.answer === "string" ? streamEvt.answer : "";
            setHallucinationStatus("");
            const docs: Document[] = Array.isArray(streamEvt?.top_k_retrieved_docs)
              ? (streamEvt.top_k_retrieved_docs as Document[])
              : Array.isArray(streamEvt?.documents)
                ? (streamEvt.documents as Document[])
                : [];
            if (docs.length > 0) {
              setHallucinationSources(docs);
            }
            const rewritten =
              (streamEvt?.rewritten_question as string) ||
              (streamEvt?.rewritten_query as string) ||
              "";
            if (rewritten) {
              setRewrittenQuery(rewritten);
            }
            if (typeof streamEvt?.reason === "string" && streamEvt.reason.length) {
              setHallucinationRaw(streamEvt.reason);
            }
            if (typeof streamEvt?.label === "number") {
              setHallucinationLabel(streamEvt.label);
            }
            if (finalText) {
              setAlternativeRaw(finalText);
            }

            // Persist final answer into the cache as hallucination result
            queryClient.setQueryData<ChaMessageType>(
              [QUERY_KEYS.conversation, conversationId],
              (old) => {
                if (!old || !old.messages?.length) return old;
                const newMessages = old.messages.map((m) => {
                  if (m.id !== message?.id) return m as MessageType;
                  const existingHallucination =
                    (m as MessageType).hallucination || ({} as Hallucination);
                  const updatedHallucination = {
                    ...existingHallucination,
                    final_answer: finalText || null,
                    reason:
                      typeof streamEvt?.reason === "string" && streamEvt.reason.length
                        ? streamEvt.reason
                        : ((m as MessageType).hallucination?.reason ??
                          (hallucinationRaw || null)),
                    rewritten_question: rewritten || null,
                    label:
                      typeof streamEvt?.label === "number"
                        ? streamEvt.label
                        : typeof hallucinationLabel === "number"
                          ? hallucinationLabel
                          : (existingHallucination?.label ?? null),
                    top_k_retrieved_docs:
                      docs.length > 0
                        ? docs
                        : (existingHallucination?.top_k_retrieved_docs ?? null),
                  } as Hallucination;
                  return {
                    ...(m as MessageType),
                    hallucination: updatedHallucination,
                  } as MessageType;
                });
                return { ...old, messages: newMessages };
              },
            );
          }
        },
      });
    } catch (e) {
      console.error("hallucination stream error", e);
      const errorMessage = handleApiError(e as ApiError);
      toast.error(errorMessage);
    } finally {
      setIsHallucinationStreaming(false);
    }
  };

  const renderableDocuments = getRenderableDocuments(message?.documents);
  const renderableHallucinationSources =
    getRenderableDocuments(hallucinationSources);
  const hasSources = !hideSources && renderableDocuments.length > 0;
  // Uploaded PDFs bypass retrieval. A stored parser route, not attachment
  // presence alone, confirms that the answer used the file.
  const source = message.metadata?.prompts?.source;
  const parserAnswer = source === "parser_overview" || source === "parser_excerpt" || source === "parser_table";
  const uploads = (message.attachments ?? []).filter((file) => file.kind === "document");
  const sourceFile = parserAnswer && uploads.length === 1 ? uploads[0] : null;
  const hasTrace = message?.trace?.length;
  const generatedWithTools =
    !hasSources &&
    message?.use_rag === true &&
    (Boolean(hasTrace) || (message?.tool_activity?.length ?? 0) > 0);

  const toggleMessageSidebar = (
    panelType: Extract<SidebarContent["type"], "sources" | "trace">,
    props: SidebarContent["props"],
  ) => {
    const isOpen =
      isOpenDynamicSidebar &&
      content?.type === panelType &&
      content?.props?.messageId === message?.id;

    if (isOpen) {
      closeDynamicSidebar();
      return;
    }

    openDynamicSidebar({ type: panelType, props });
  };

  const sandboxConversationId = conversationId || message?.conversation_id;

  // Once, not twice: the label was computed again inside its own guard.
  const answeredByLabel = ANSWERED_BY_ENABLED
    ? getAnsweredByLabel(message, models)
    : undefined;
  const usedFallback = message.metadata?.prompts?.used_fallback_llm === true;
  // With FEATURE_AGENT_STEPS the switch row in the steps block says why the
  // model failed; without it this line does, whatever FEATURE_ANSWERED_BY is.
  const failedModelNotice = AGENT_STEPS_ENABLED ? null : fallbackReasonText(message);

  return (
    <div>
      <div
        className={`flex ${
          !hasSources && "flex-col"
        } md:flex-row md:items-center justify-between gap-2 mb-4`}
      >
        <div className="flex min-w-0 flex-col gap-2">
          {/* Wraps instead of squeezing: in a narrow chat column (wide right
              sidebar) the labels used to break one word per line and the
              buttons overflowed into a horizontal scrollbar. */}
          <div className="flex flex-wrap items-center gap-2">
            {parserAnswer && !hasSources ? (
              <div data-testid="message-document-source" className="flex min-w-0 max-w-full flex-wrap items-center gap-x-2 text-sm">
                <FontAwesomeIcon icon={faBullseye} className="size-3" />
                <span>{sourceFile ? "Source" : "Source — uploaded document"}</span>
                {sourceFile && <ArtifactDownloadChip href={sourceFile.url} filename={sourceFile.filename} />}
              </div>
            ) : hideSources ? null : hasSources ? (
              <Button
                variant="primary"
                data-testid="message-sources-button"
                onClick={() =>
                  toggleMessageSidebar("sources", {
                    sources: renderableDocuments,
                    messageId: message?.id,
                  })
                }
              >
                <FontAwesomeIcon icon={faBullseye} className="size-4" />
                <span className="font-['NotesESA']">Sources</span>
                <span className="font-['NotesESA']">
                  ({renderableDocuments.length})
                </span>
              </Button>
            ) : (
              <div className="flex items-center gap-2">
                <FontAwesomeIcon icon={faBullseye} className="size-3" />
                <span className="font-['NotesESA'] text-sm">
                  {generatedWithTools
                    ? "This answer was generated with tools"
                    : "No source citations available"}
                </span>
              </div>
            )}
            {/* With FEATURE_AGENT_STEPS on the inline block replaces this
                panel unless FEATURE_TRACE_SIDEBAR keeps it. */}
            {TRACE_BUTTON_ENABLED && hasTrace ? (
              <Button
                variant="primary"
                data-testid="message-trace-button"
                onClick={() =>
                  toggleMessageSidebar("trace", {
                    trace: message?.trace || [],
                    question: message?.input,
                    totalS: messageTurnTotalS(message?.trace, message?.metadata, Boolean(message?.stopped)),
                    messageId: message?.id,
                  })
                }
              >
                <FontAwesomeIcon icon={faListUl} className="size-4" />
                <span className="font-['NotesESA']">Trace</span>
                <span className="font-['NotesESA']">
                  ({message?.trace?.length})
                </span>
              </Button>
            ) : null}
            {/* The sandbox and its files belong to the conversation, so every
                answer opens the same panel. */}
            {SANDBOX_EXPLORER_ENABLED && sandboxConversationId ? (
              <Button
                variant="primary"
                data-testid="message-sandbox-button"
                onClick={() =>
                  openDynamicSidebar({
                    type: "sandbox",
                    props: { conversationId: sandboxConversationId },
                  })
                }
              >
                <FontAwesomeIcon icon={faFolderTree} className="size-4" />
                <span className="font-['NotesESA']">Sandbox</span>
              </Button>
            ) : null}
            {/* The report names this answer, so whoever triages it lands on
                the right generation. An optimistic id (still streaming, or
                not saved yet) means nothing to the backend: disabled. */}
            {REPORT_BUG_ENABLED && message?.id ? (
              <Button
                variant="primary"
                data-testid="message-report-bug-button"
                aria-haspopup="dialog"
                disabled={!isPersistedId(message.id)}
                onClick={() =>
                  void openBugReport(() => setIsReportBugDialogOpen(true))
                }
              >
                <FontAwesomeIcon icon={faBug} className="size-4" />
                <span className="font-['NotesESA']">Report a bug</span>
              </Button>
            ) : null}
            <Button
              variant="outline"
              onClick={handleHallucinationDetect}
              disabled={isHallucinationStreaming}
            >
              <span className="font-['NotesESA']">Hallucination Detector</span>
            </Button>
            {/* No label, no claim: an optimistic message has no attribution
                data yet, and "Unknown model" read as an error. */}
            {answeredByLabel && (
              <div className="text-sm text-natural-500">
                Answered by: {answeredByLabel}
                {message?.metadata?.generated_model_name &&
                  ` (${message.metadata.generated_model_name})`}
                {/* The custom model's id names who answered only when it did:
                    after a fallback it is the model that failed. */}
                {message?.metadata?.prompts?.custom_model_name &&
                  !message?.metadata?.generated_model_name &&
                  !usedFallback &&
                  ` (${message.metadata.prompts.custom_model_name})`}
              </div>
            )}
            {failedModelNotice && (
              <p data-testid="fallback-reason" className="text-sm text-danger-300 [overflow-wrap:anywhere]">
                {failedModelNotice}
              </p>
            )}
          </div>
        </div>
        <div className="self-end cursor-pointer flex items-center">
          <Button
            variant="icon"
            data-testid="message-thumb-up"
            onClick={handleLike}
          >
            <FontAwesomeIcon
              icon={isThumbsUp ? faThumbsUpSolid : faThumbsUp}
              className="size-4 hover:text-natural-200 transition-colors duration-200 cursor-pointer"
            />
          </Button>

          <Button
            variant="icon"
            data-testid="message-thumb-down"
            onClick={handleDislike}
          >
            <FontAwesomeIcon
              onClick={handleDislike}
              icon={isThumbsDown ? faThumbsDownSolid : faThumbsDown}
              className="size-4 hover:text-natural-200 transition-colors duration-200 cursor-pointer"
            />
          </Button>

          <Button
            variant="icon"
            data-testid="message-copy"
            aria-label="Copy answer"
            onClick={handleCopy}
          >
            {isCopied ? (
              <FontAwesomeIcon
                icon={faCheck}
                className="size-4 text-natural-50"
              />
            ) : (
              <FontAwesomeIcon
                onClick={handleCopy}
                icon={faCopy}
                className="size-4 hover:text-natural-200 transition-colors duration-200 cursor-pointer"
              />
            )}
          </Button>
        </div>
        {REPORT_BUG_ENABLED && message?.id ? (
          <ReportBugDialog
            isOpen={isReportBugDialogOpen}
            onOpenChange={setIsReportBugDialogOpen}
            target={{
              conversationId: conversationId || message.conversation_id,
              messageId: message.id,
              traceId: message.trace_id,
            }}
          />
        ) : null}
        <SendFeedbackDialog
          isOpen={isSendFeedbackDialogOpen}
          onOpenChange={setIsSendFeedbackDialogOpen}
          onSendFeedback={(feedbackText) => {
            setIsThumbsDown(true);
            setIsThumbsUp(false);
            sendFeedback({
              messageId: message?.id,
              conversationId,
              feedback: FeedbackEnum.BAD,
              feedback_reason: feedbackText,
            });
            if (conversationId && message?.id) {
              queryClient.setQueryData<ChaMessageType>(
                [QUERY_KEYS.conversation, conversationId],
                (old) => {
                  if (!old || !old.messages?.length) return old;
                  const newMessages = old.messages.map((m) => {
                    if (m.id !== message.id) return m as MessageType;
                    return {
                      ...(m as MessageType),
                      feedback: FeedbackEnum.BAD,
                      feedback_reason: feedbackText,
                    } as MessageType;
                  });
                  return { ...old, messages: newMessages };
                },
              );
            }
          }}
        />
      </div>
      {(isHallucinationStreaming || hallucinationRaw || alternativeRaw) && (
        <div className="pl-0">
          {hallucinationStatus && (
            <div className="mb-2 text-sm font-bold text-natural-50 animate-pulse">
              {hallucinationStatus}
            </div>
          )}
          <div className="space-y-3">
            <div
              data-testid="hallucination-result"
              data-label={hallucinationLabel ?? ""}
            >
              <h3
                data-testid="hallucination-heading"
                className="font-['NotesESA'] mb-1 font-bold"
              >
                {hallucinationHeading(hallucinationLabel)}
              </h3>
              {Boolean(hallucinationDisplay) && (
                <div className="text-sm md:text-base">
                  <SmartText text={hallucinationDisplay} />
                </div>
              )}
            </div>
            {Boolean(rewrittenQuery) && (
              <div>
                <span className="font-['NotesESA'] font-bold">
                  Searched for:{" "}
                </span>
                <span className="whitespace-pre-wrap break-words">
                  {rewrittenQuery}
                </span>
              </div>
            )}
            {Number(hallucinationLabel) === 1 && Boolean(alternativeRaw) && (
              <div>
                <h3 className="font-['NotesESA'] mb-2 font-bold">
                  Alternative answer:
                </h3>
                <SmartText text={alternativeDisplay} />
              </div>
            )}
          </div>
          {!isHallucinationStreaming && (
            <div className="mt-3 flex items-center justify-between">
              {renderableHallucinationSources.length > 0 ? (
                <Button
                  variant="primary"
                  onClick={() => {
                    const isSourcesOpen =
                      isOpenDynamicSidebar && content?.type === "sources";
                    const currentMessageId = content?.props?.messageId;
                    if (isSourcesOpen && currentMessageId === message?.id) {
                      closeDynamicSidebar();
                    } else {
                      openDynamicSidebar({
                        type: "sources",
                        props: {
                          sources: renderableHallucinationSources,
                          messageId: message?.id,
                        },
                      });
                    }
                  }}
                >
                  <FontAwesomeIcon icon={faBullseye} className="size-4" />
                  <span className="font-['NotesESA']">Sources</span>
                  <span className="font-['NotesESA']">
                    ({renderableHallucinationSources.length})
                  </span>
                </Button>
              ) : (
                <div />
              )}
              <div className="self-end cursor-pointer flex items-center">
                <Button
                  variant="icon"
                  onClick={() => {
                    if (!hallucIsThumbsUp) {
                      setHallucIsThumbsUp(true);
                      setHallucIsThumbsDown(false);
                      sendFeedback({
                        messageId: message?.id,
                        conversationId,
                        hallucination_feedback: FeedbackEnum.GOOD,
                      });
                      if (conversationId && message?.id) {
                        queryClient.setQueryData<ChaMessageType>(
                          [QUERY_KEYS.conversation, conversationId],
                          (old) => {
                            if (!old || !old.messages?.length) return old;
                            const newMessages = old.messages.map((m) => {
                              if (m.id !== message.id) return m as MessageType;
                              const existingHalluc =
                                (m as MessageType).hallucination || ({} as Hallucination);
                              return {
                                ...(m as MessageType),
                                hallucination: {
                                  ...existingHalluc,
                                  feedback: FeedbackEnum.GOOD,
                                  feedback_reason: null,
                                } as Hallucination,
                              } as MessageType;
                            });
                            return { ...old, messages: newMessages };
                          },
                        );
                      }
                    }
                  }}
                >
                  <FontAwesomeIcon
                    icon={hallucIsThumbsUp ? faThumbsUpSolid : faThumbsUp}
                    className="size-4 hover:text-natural-200 transition-colors duration-200 cursor-pointer"
                  />
                </Button>

                <Button
                  variant="icon"
                  onClick={() => {
                    if (!hallucIsThumbsDown) {
                      setIsHallucSendFeedbackDialogOpen(true);
                    }
                  }}
                >
                  <FontAwesomeIcon
                    icon={hallucIsThumbsDown ? faThumbsDownSolid : faThumbsDown}
                    className="size-4 hover:text-natural-200 transition-colors duration-200 cursor-pointer"
                  />
                </Button>

                <Button
                  variant="icon"
                  disabled={!hallucinationCopyText}
                  onClick={() => {
                    if (!hallucinationCopyText) return;
                    copyToClipboardHallucination(hallucinationCopyText);
                    if (!hallucWasCopied) {
                      sendFeedback({
                        messageId: message?.id,
                        conversationId,
                        hallucination_was_copied: true,
                      });
                      setHallucWasCopied(true);
                      if (conversationId && message?.id) {
                        queryClient.setQueryData<ChaMessageType>(
                          [QUERY_KEYS.conversation, conversationId],
                          (old) => {
                            if (!old || !old.messages?.length) return old;
                            const newMessages = old.messages.map((m) => {
                              if (m.id !== message.id) return m as MessageType;
                              const existingHalluc =
                                (m as MessageType).hallucination || ({} as Hallucination);
                              return {
                                ...(m as MessageType),
                                hallucination: {
                                  ...existingHalluc,
                                  was_copied: true,
                                } as Hallucination,
                              } as MessageType;
                            });
                            return { ...old, messages: newMessages };
                          },
                        );
                      }
                    }
                  }}
                >
                  {isHallucCopied ? (
                    <FontAwesomeIcon
                      icon={faCheck}
                      className="size-4 text-natural-50"
                    />
                  ) : (
                    <FontAwesomeIcon
                      icon={faCopy}
                      className="size-4 hover:text-natural-200 transition-colors duration-200 cursor-pointer"
                    />
                  )}
                </Button>
              </div>
            </div>
          )}
          <SendFeedbackDialog
            isOpen={isHallucSendFeedbackDialogOpen}
            onOpenChange={setIsHallucSendFeedbackDialogOpen}
            onSendFeedback={(feedbackText) => {
              setHallucIsThumbsDown(true);
              setHallucIsThumbsUp(false);
              sendFeedback({
                messageId: message?.id,
                conversationId,
                hallucination_feedback: FeedbackEnum.BAD,
                hallucination_feedback_reason: feedbackText,
              });
              if (conversationId && message?.id) {
                queryClient.setQueryData<ChaMessageType>(
                  [QUERY_KEYS.conversation, conversationId],
                  (old) => {
                    if (!old || !old.messages?.length) return old;
                    const newMessages = old.messages.map((m) => {
                      if (m.id !== message.id) return m as MessageType;
                      const existingHalluc =
                        (m as MessageType).hallucination || ({} as Hallucination);
                      return {
                        ...(m as MessageType),
                        hallucination: {
                          ...existingHalluc,
                          feedback: FeedbackEnum.BAD,
                          feedback_reason: feedbackText,
                        } as Hallucination,
                      } as MessageType;
                    });
                    return { ...old, messages: newMessages };
                  },
                );
              }
            }}
          />
        </div>
      )}
    </div>
  );
};
