import { useState, useEffect, useId, useMemo, useRef, type ReactNode } from "react";
import SmartText from "@/components/ui/LazySmartText";
import { MessageFooter } from "./MessageFooter";
import type { MessageType, ModelListResponse, RawMessageAttachment } from "@/types";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/utils";
import { useSmoothStream } from "@/hooks/useSmoothStream";
import { AuthenticatedImage } from "@/components/ui/AuthenticatedImage";
import { ImageLightbox } from "@/components/ui/ImageLightbox";
import { ArtifactDownloadChip } from "@/components/ui/ArtifactDownloadChip";
import { toImageAttachment } from "@/utilities/attachments";
import { stripIncompleteImage } from "@/utilities/stripIncompleteImage";
import { createAutoFollow } from "@/utilities/autoFollow";
import { generationErrorText, partialAnswerNotice } from "@/utilities/generationError";
import {
  monotonicStreamingOutput,
  selectStreamingCandidate,
} from "@/utilities/streamingOutput";
import { SummarizingIndicator } from "./SummarizingIndicator";
import { ToolActivityBar } from "./ToolActivityBar";
import { AgentSteps } from "./AgentSteps";
import {
  AGENT_STEPS_ENABLED,
  INLINE_CITATIONS_ENABLED,
  STREAMDOWN_ENABLED,
} from "@/utilities/features";
import {
  hasInlineCitations,
  markCitations,
  normalizeCitations,
  normalizeRetrieved,
  scrubPlaceholders,
  shareNumbersByDocument,
  uncitedSources,
  type MarkerInstance,
} from "@/utilities/citations";
import { CitationsProvider } from "./citations/CitationsContext";
import { MessageSources } from "./citations/MessageSources";
import {
  turnTimeS,
  hasAgentStepRows,
  sendTimeFromId,
  storedFallback,
  turnStartFromId,
  type CollectionCatalog,
  type SentDocumentStep,
} from "@/utilities/agentSteps";
import { answeredModelLabel } from "@/utilities/modelLabel";

const NO_MARKERS: readonly MarkerInstance[] = [];

/** The citations provider around a turn that carries citations; a plain fragment otherwise. */
const CitationsScope = ({
  enabled,
  children,
  ...props
}: Omit<Parameters<typeof CitationsProvider>[0], "children"> & {
  enabled: boolean;
  children: ReactNode;
}) => (enabled ? <CitationsProvider {...props}>{children}</CitationsProvider> : <>{children}</>);

type MessageProps = {
  message: MessageType;
  isSending: boolean;
  isLastMessage: boolean;
  /** The backend still generates this turn but no stream of this page feeds
   * it (reloaded mid-turn): it shows as working, never as failed. */
  isRunning?: boolean;
  scrollContainerRef?: React.RefObject<HTMLDivElement | null>;
  messageIndex?: number;
  /** Collection labels for the knowledge base rows of the agent steps. */
  collections?: CollectionCatalog | null;
  /** Platform models, for the label of the model that answered. */
  models?: ModelListResponse;
  /** Opens the My collections panel from a private source chip. */
  onOpenMyCollections?: () => void;
};

/** The conversation documents a stored message was sent with (backend `kind: "document"`). */
const sentDocumentSteps = (attachments: MessageType["attachments"]): SentDocumentStep[] =>
  (attachments ?? [])
    .filter((a: RawMessageAttachment) => a.kind === "document")
    .map((a) => ({ filename: a.filename, pages: a.pages, parse_seconds: a.parse_seconds }));

export const Message = ({
  message,
  isSending,
  isLastMessage,
  isRunning = false,
  scrollContainerRef,
  messageIndex,
  collections,
  models,
  onOpenMyCollections,
}: MessageProps) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [isOverflowing, setIsOverflowing] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const messageRef = useRef<HTMLDivElement | null>(null);
  const textRef = useRef<HTMLDivElement | null>(null);
  // Mirrors isExpanded for the ResizeObserver callback, which outlives renders.
  const isExpandedRef = useRef(false);
  const inputId = useId();

  const attachments = (message.attachments ?? []).map(toImageAttachment);
  // Only images join the thumbnail grid + lightbox; other uploads (pdf, csv,
  // ...) render as download chips. The lightbox indexes the image list only.
  const imageAttachments = attachments.filter((a) =>
    (a.content_type ?? "").startsWith("image/"),
  );
  const fileAttachments = attachments.filter(
    (a) => !(a.content_type ?? "").startsWith("image/"),
  );

  const isStreamingTarget = (isSending || isRunning) && isLastMessage;
  // A timeout that cut an answer already on screen: say so under the text,
  // once the stream is over. A user Stop has its own line.
  const incompleteNotice =
    !isStreamingTarget && !message.stopped && message.output
      ? partialAnswerNotice(message.metadata?.error)
      : null;
  // Announced only when this turn streamed here: a cut turn read back with
  // the conversation is history, and a live region per old turn would make
  // a screen reader read every one of them at load.
  const [streamedHere, setStreamedHere] = useState(isStreamingTarget);
  if (isStreamingTarget && !streamedHere) setStreamedHere(true);

  // Live tool activity of the active streaming target. FEATURE_AGENT_STEPS
  // on: it drives the agent steps block, which reads the stored trace once
  // the turn is persisted. Off: one chip per tool call while the turn streams.
  const toolActivity = message.tool_activity ?? [];
  const showToolActivity = isStreamingTarget && toolActivity.length > 0;
  const showToolChips = !AGENT_STEPS_ENABLED && showToolActivity;
  // A live turn shows the steps block from the start: its header is the
  // turn's one status line ("Thinking…", the running step, the timer), so the
  // streamed status notices and the summarizing line stay out of the bubble.
  // Every turn is agentic now (the classic routes are gone).
  const stepsBlockLive =
    AGENT_STEPS_ENABLED && isStreamingTarget && !message.stopped;

  // A stopped turn says "stopped" once: with the steps block on screen its
  // header does ("Stopped after 14s"), and the legacy line is kept for
  // screen readers only. Flag off, the line shows as before.
  // The switch row and why the chosen model failed, once the message is
  // read back: the stored trace keeps no switch step.
  const fallback = useMemo(
    () => storedFallback(message),
    [message.request_input, message.metadata],
  );
  const stepsShowStop = useMemo(
    () =>
      AGENT_STEPS_ENABLED &&
      Boolean(message.stopped) &&
      hasAgentStepRows(message.tool_activity, message.trace, true, fallback),
    [message.stopped, message.tool_activity, message.trace, fallback],
  );
  const stoppedLineClass = stepsShowStop ? "sr-only" : undefined;

  // History compression is a real wait, not a status notice. It leaves as
  // soon as answer text exists, so a lost "finished" cannot sit beside tokens.
  const showSummarizing =
    isStreamingTarget && Boolean(message.summarizing) && !message.output;

  const awaitingOutput = isLastMessage && !message?.output;
  const showLoading =
    awaitingOutput &&
    (isSending ||
      isRunning ||
      Boolean(message.pre_answer_notices?.length) ||
      Boolean(message.reading_documents) ||
      showToolActivity ||
      showSummarizing);
  const persistKey = `${message.conversation_id ?? ""}:${String(
    messageIndex ?? (isLastMessage ? "last" : ""),
  )}`;
  const smoothed = useSmoothStream(
    message.output || "",
    isStreamingTarget,
    {
      ratePerSecond: 100,
      chunkSize: 1,
      stopImmediately: Boolean(message.stopped),
    },
    persistKey,
  );
  // The rendered length must never go backward. When the smooth-stream queue
  // momentarily empties the candidate below flips from the full `output` to a
  // shorter `smoothed` prefix; showing that made the tail characters appear,
  // vanish, and re-type. Hold the high-water mark in a ref and slice the fuller
  // source so the answer only ever grows. Reset it when this slot switches to a
  // different message (persistKey changes) so a new turn types from the start.
  const shownLengthRef = useRef(0);
  const lastPersistKeyRef = useRef(persistKey);
  if (lastPersistKeyRef.current !== persistKey) {
    lastPersistKeyRef.current = persistKey;
    shownLengthRef.current = 0;
  }
  const candidateOutput = selectStreamingCandidate(
    smoothed,
    message.output || "",
    isStreamingTarget,
  );
  const { text: effectiveOutput, shownLength } = monotonicStreamingOutput(
    candidateOutput,
    message.output || "",
    shownLengthRef.current,
  );
  shownLengthRef.current = shownLength;

  // While this message is the active streaming target, drop a trailing
  // half-typed image token so no raw markdown flashes and no partial URL is
  // fetched. Persisted/complete messages are rendered verbatim.
  const displayOutput =
    isStreamingTarget && effectiveOutput
      ? stripIncompleteImage(effectiveOutput)
      : effectiveOutput;

  // Whether autoscroll should keep the view pinned to the bottom. A closure
  // behind a ref, not state: the autoscroll effect below runs on every
  // smooth-stream frame and needs the current value synchronously, while a
  // state read is one render stale and its own scrollTo re-latched it, which
  // is what made scroll-up during streaming snap back (20 = px buffer from
  // the bottom that still counts as "near bottom").
  const autoFollowRef = useRef(createAutoFollow(20));
  // Coalesces autoscroll to one scrollTo per animation frame (see the effect
  // below); holds the pending frame id, or null when none is queued.
  const scrollRafRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isLastMessage) return; // only one listener for the list
    const container = scrollContainerRef?.current;
    if (!container) return;

    const handleScroll = () => {
      const distanceFromBottom =
        container.scrollHeight - (container.scrollTop + container.clientHeight);
      autoFollowRef.current.onScroll(distanceFromBottom);
    };
    const handleWheel = (e: WheelEvent) => {
      autoFollowRef.current.onWheel(e.deltaY);
    };

    // Initialize immediately in case we're already scrolled: no
    // markProgrammatic has run yet, so this just measures.
    handleScroll();
    container.addEventListener("scroll", handleScroll, { passive: true });
    container.addEventListener("wheel", handleWheel, { passive: true });
    return () => {
      container.removeEventListener("scroll", handleScroll as EventListener);
      container.removeEventListener("wheel", handleWheel as EventListener);
    };
  }, [scrollContainerRef, isLastMessage]);

  // Autoscroll while streaming so the newest tokens remain visible, coalesced
  // to one scrollTo per animation frame. effectiveOutput can change up to
  // ~100x/second; a synchronous scrollTo on each change thrashed layout on the
  // streaming hot path. The guard drops extra changes within the same frame,
  // and the queued frame scrolls once to the latest bottom.
  useEffect(() => {
    const container = scrollContainerRef?.current;
    if (!container) return;
    if (scrollRafRef.current !== null) return; // a scroll is already queued
    if (!autoFollowRef.current.shouldFollow()) return;

    scrollRafRef.current = requestAnimationFrame(() => {
      scrollRafRef.current = null;
      const el = scrollContainerRef?.current;
      if (!el) return;
      // Re-check: the user may have scrolled up between scheduling and now.
      if (!autoFollowRef.current.shouldFollow()) return;
      // This scrollTo fires the scroll handler above; arming the one-shot flag
      // keeps that programmatic event from re-engaging follow over a scroll-up.
      autoFollowRef.current.markProgrammatic();
      el.scrollTo({ top: el.scrollHeight, behavior: "auto" });
    });
  }, [effectiveOutput, scrollContainerRef]);

  // Cancel any queued autoscroll frame on unmount.
  useEffect(
    () => () => {
      if (scrollRafRef.current !== null) {
        cancelAnimationFrame(scrollRafRef.current);
      }
    },
    [],
  );

  // Whether the user text overflows the six-line clamp. Re-measured whenever
  // the text box resizes (viewport, sidebar drag, font step, webfont swap), not
  // only when the text changes. While expanded nothing is clamped, so the last
  // collapsed measure is kept; collapsing resizes the box and measures again.
  useEffect(() => {
    const element = textRef.current;
    if (!element) return;
    const measure = () => {
      if (isExpandedRef.current) return;
      setIsOverflowing(element.scrollHeight > element.clientHeight);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [message.input]);

  const toggleExpanded = () => {
    const next = !isExpanded;
    isExpandedRef.current = next;
    setIsExpanded(next);
  };

  // Inline citations: only turns whose backend sent the lists. The markers
  // follow the shown text, so a marker appears once its `[n]` has streamed.
  const withCitations =
    INLINE_CITATIONS_ENABLED && hasInlineCitations(message.metadata);
  const citations = useMemo(
    () =>
      withCitations
        ? shareNumbersByDocument(normalizeCitations(message.metadata?.citations))
        : [],
    [withCitations, message.metadata?.citations],
  );
  const retrievedSources = useMemo(
    () =>
      withCitations
        ? uncitedSources(normalizeRetrieved(message.metadata?.sources_retrieved), citations)
        : [],
    [withCitations, message.metadata?.sources_retrieved, citations],
  );
  // With the flag on every answer goes through markCitations (it also scrubs
  // placeholder code points from the text), and the provider and the answer
  // keep one shape, so the first citations frame mid-stream remounts nothing.
  const marked = useMemo(
    () => (INLINE_CITATIONS_ENABLED ? markCitations(displayOutput, citations) : null),
    [displayOutput, citations],
  );

  const isRequery = message.metadata?.prompts?.rag_decision_result?.use_rag;
  const requery = `**Searched for: ${
    message.metadata?.prompts?.rag_decision_result?.requery || message.input
  }**\n\n`;
  const requeryText = INLINE_CITATIONS_ENABLED ? scrubPlaceholders(requery) : requery;

  return (
    <div
      className="flex flex-col gap-3"
      ref={messageRef}
      data-testid="message"
      data-message-id={message.id}
    >
      {/* USER BUBBLE */}
      <div className="flex justify-end">
        <div
          data-testid="message-user-bubble"
          className="max-w-[min(1200px,90%)] bg-primary-900 border-2 border-primary-400 text-natural-50 rounded-2xl rounded-br-sm px-4 py-3 shadow-sm in-data-[theme=light]:shadow-none in-data-[theme=light]:border-composer-edge"
        >
          {imageAttachments.length > 0 && (
            <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {imageAttachments.map((attachment, index) => (
                <AuthenticatedImage
                  key={attachment.id || `${attachment.url}-${index}`}
                  src={attachment.url}
                  alt={attachment.filename}
                  onClick={() => setLightboxIndex(index)}
                  data-testid="message-attachment-image"
                  className="h-28 w-full rounded-lg object-cover cursor-zoom-in"
                />
              ))}
            </div>
          )}
          {fileAttachments.length > 0 && (
            <div className="mb-3 flex flex-wrap gap-2">
              {fileAttachments.map((attachment, index) => (
                <ArtifactDownloadChip
                  key={attachment.id || `${attachment.url}-${index}`}
                  href={attachment.url}
                  filename={attachment.filename}
                />
              ))}
            </div>
          )}
          <div
            ref={(el) => {
              textRef.current = el;
            }}
            id={inputId}
            data-testid="message-user-input"
            className={cn(
              "md:text-base text-sm 3xl:text-2xl whitespace-pre-wrap break-words overflow-hidden",
              isExpanded ? "line-clamp-none" : "line-clamp-6",
            )}
          >
            {message.input}
          </div>
          {(isOverflowing || isExpanded) && (
            // Light maps the ring to the focus token (#008E7A, 4.1:1 on the white bubble); the text reads as is (natural-100 is #003247 in light).
            <button
              type="button"
              onClick={toggleExpanded}
              aria-expanded={isExpanded}
              aria-controls={inputId}
              data-testid="message-show-more"
              className="mt-2 block w-fit leading-none cursor-pointer text-xs text-natural-100 select-none outline-none hover:text-natural-50 focus-visible:ring-2 focus-visible:ring-primary-300 in-data-[theme=light]:focus-visible:ring-focus"
            >
              {isExpanded ? "Show less" : "Show more"}
            </button>
          )}
        </div>
      </div>

      {/* ASSISTANT BUBBLE. Dark: natural-900, the chat ground itself, so the
          block has no visible fill. Light mirrors that with the chat ground
          (#F5F5F5) instead of the white natural-900. With FEATURE_AGENT_STEPS
          the turn (steps plus answer) sits in the A1 preview card: the
          surface primary-600 `#001923` on the dark chat ground, ESA white
          (natural-900 light) on the light one (BRAND.md: messages and cards
          white), same radius, 16 px inside. */}
      <div
        data-testid="message-assistant-surface"
        className={
          AGENT_STEPS_ENABLED
            ? "bg-primary-600 in-data-[theme=light]:bg-natural-900 rounded-tl-[20px] rounded-br-[20px] px-4 pb-4 pt-0 relative"
            : "bg-natural-900 in-data-[theme=light]:bg-(--color-chat-ground) rounded-tl-[20px] rounded-br-[20px] pb-4 pt-0 relative"
        }
      >
        {/* With citations the provider spans the steps block too: its source
            chips open the same cards as the markers. */}
        <CitationsScope
          enabled={INLINE_CITATIONS_ENABLED}
          markers={marked?.markers ?? NO_MARKERS}
          citations={citations}
          retrieved={retrievedSources}
          scope={persistKey}
          onOpenMyCollections={onOpenMyCollections}
        >
        <div className={AGENT_STEPS_ENABLED ? "md:pt-8 pt-4" : "md:pt-8 pt-4 px-[1px]"}>
          {/* Above the answer so the steps stay visible while tokens stream;
              it folds itself when the answer starts. */}
          {AGENT_STEPS_ENABLED && (
            <AgentSteps
              activity={toolActivity}
              trace={message.trace}
              fallback={fallback}
              live={isStreamingTarget}
              answerStarted={Boolean(effectiveOutput)}
              stopped={Boolean(message.stopped)}
              failed={Boolean(message.metadata?.error)}
              agentic={stepsBlockLive}
              summarizing={showSummarizing}
              collections={collections}
              modelLabel={answeredModelLabel(message, models)}
              startedAt={
                isStreamingTarget
                  ? isRunning
                    ? turnStartFromId(message.id)
                    : sendTimeFromId(message.id)
                  : null
              }
              workS={turnTimeS(message.metadata)}
              responseS={message.metadata?.latencies?.total_latency}
              firstTokenS={message.metadata?.latencies?.first_token_latency}
              documents={sentDocumentSteps(message.attachments)}
              conversationId={message.conversation_id ?? null}
              onOpenMyCollections={onOpenMyCollections}
            />
          )}
          {effectiveOutput ? (
            <>
              {/* Above the answer so the chips stay visible while tokens
                  stream, instead of vanishing at the first token. */}
              {showToolChips && (
                <div className="mb-3">
                  <ToolActivityBar activity={toolActivity} />
                </div>
              )}
              <div
                data-testid="message-answer"
                data-searched-for={isRequery ? "true" : "false"}
              >
                <SmartText
                  text={`${isRequery ? requeryText : ""}${marked ? marked.text : displayOutput}`}
                  markers={marked?.markers}
                  // Read by Streamdown only: off, SmartText re-renders as before.
                  isStreaming={STREAMDOWN_ENABLED && isStreamingTarget}
                />
              </div>
              {withCitations && (
                <MessageSources
                  citations={citations}
                  retrieved={retrievedSources}
                  answer={message.output || ""}
                />
              )}
              {message.stopped && (
                <p
                  data-testid="message-stopped"
                  className={
                    stoppedLineClass ?? "mt-2 text-sm text-natural-500 italic"
                  }
                >
                  Generation stopped
                </p>
              )}
              {incompleteNotice && (
                <p
                  data-testid="message-incomplete"
                  role={streamedHere ? "status" : undefined}
                  className="mt-2 text-sm text-danger-300"
                >
                  {incompleteNotice}
                </p>
              )}
            </>
          ) : showLoading ? (
            <div
              data-testid="message-loading"
              className="flex flex-col gap-2 text-natural-600"
            >
              {message.reading_documents && !stepsBlockLive ? (
                // Without the steps block (flag off): the upload and the
                // parse of the documents, which the block shows as steps.
                <div
                  data-testid="message-reading-documents"
                  role="status"
                  className="mb-2 text-base font-bold text-natural-50 animate-pulse"
                >
                  {message.reading_documents}
                </div>
              ) : null}
              {!stepsBlockLive && message.pre_answer_notices?.length ? (
                <div className="mb-2 space-y-1">
                  {message.pre_answer_notices.map((notice, idx) => (
                    <div
                      key={`notice-${idx}`}
                      className="text-base font-bold text-natural-50 animate-pulse"
                    >
                      {notice}
                    </div>
                  ))}
                </div>
              ) : null}
              {showSummarizing && !stepsBlockLive && <SummarizingIndicator />}
              {showToolChips && <ToolActivityBar activity={toolActivity} />}
              {(stepsBlockLive || !message.pre_answer_notices?.length) &&
                !(message.reading_documents && !stepsBlockLive) &&
                !showToolActivity &&
                !showSummarizing && (
                  <>
                    <Skeleton className="w-full h-2 max-w-[98%]" />
                    <Skeleton className="w-full h-2 max-w-[100%]" />
                    <Skeleton className="w-full h-2 max-w-[97%]" />
                    <Skeleton className="w-full max-w-[87%] h-2" />
                    <Skeleton className="w-full max-w-[40%] h-2" />
                  </>
                )}
            </div>
          ) : message.stopped ? (
            <p
              data-testid="message-stopped"
              className={stoppedLineClass ?? "text-sm text-natural-500 italic"}
            >
              Generation stopped
            </p>
          ) : !message.output &&
            !isSending &&
            (isLastMessage
              ? !message.pre_answer_notices?.length && !message.reading_documents
              : // A failed turn the user moved past would otherwise render as
                // a blank bubble with no trace of what happened.
                Boolean(message.metadata?.error)) ? (
            <p data-testid="message-error" className="text-danger-400">
              {generationErrorText(message.metadata?.error)}
            </p>
          ) : null}
        </div>
        </CitationsScope>

        {/* FOOTER SECTION */}
        {/* A turn that produced no output has nothing to attribute or
            hallucination-check: no footer, and no padding for it either. The
            spacer used to render unconditionally, leaving 2rem of nothing
            under a stopped or failed message. */}
        {!showLoading && !isStreamingTarget && Boolean(message.output) && (
          <div className="pt-8">
            <MessageFooter message={message} hideSources={withCitations} />
          </div>
        )}
      </div>

      {lightboxIndex !== null && (
        <ImageLightbox
          images={imageAttachments.map((attachment) => ({
            src: attachment.url,
            alt: attachment.filename,
          }))}
          initialIndex={lightboxIndex}
          open={lightboxIndex !== null}
          onOpenChange={(open) => !open && setLightboxIndex(null)}
        />
      )}
    </div>
  );
};
