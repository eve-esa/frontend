import { MessageList } from "./MessageList";
import { MessageInput } from "./MessageInput";
import { ChatHeader } from "./ChatHeader";
import { useEffect, useRef, useState, useCallback } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faChevronDown } from "@fortawesome/free-solid-svg-icons";
import { useGetConversation } from "@/services/useGetConversation";
import { useRunningTurn } from "@/hooks/useRunningTurn";
import { useSendRequest } from "@/services/useSendRequest";
import { useNavigate, useParams } from "react-router-dom";
import { LOCAL_STORAGE_DRAFT_NEW_CONVERSATION } from "@/utilities/localStorage";
import { readStoredSettings } from "@/utilities/messageDefaultSettings";
import { useScrollToBottom } from "@/hooks/useScrollToBottom";
import { useNavigationBlocker } from "@/hooks/useNavigationBlocker";
import { MessageSkeleton } from "./MessageSkeleton";
import { routes } from "@/utilities/routes";
import { adaptSettingsForRequest } from "@/utilities/helpers";
import {
  getStoredModelSelection,
  reconcileModelSelection,
} from "@/utilities/modelSelection";
import type { ImageAttachment } from "@/types";
import {
  parseDraftNewConversation,
  type DraftNewConversation,
} from "@/utilities/draftNewConversation";
import { StopRequestWarningDialog } from "./StopRequestWarningDialog";
import { useSidebar } from "./DynamicSidebarProvider";
import { useIsMutating, useQueryClient } from "@tanstack/react-query";
import { MUTATION_KEYS, QUERY_KEYS } from "@/services/keys";
import { useRetry } from "@/services/useRetry";
import { prefetchTokenUsage } from "@/services/useTokenUsage";
import { useListModels } from "@/services/useListModels";
import { MOBILE_COMPOSER_ENABLED } from "@/utilities/features";
import type { SentDocuments } from "@/services/useConversationDocuments";
import { takePendingDocuments } from "@/services/pendingDocuments";
import { type PendingTurn, useResumePendingTurn } from "@/services/pendingTurn";

export const Chat = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { conversationId } = useParams();
  const firstMessageSent = useRef(false);
  const { setPendingConversation, removePendingConversation } = useSidebar();
  const [draftMessage, setDraftMessage] = useState<DraftNewConversation | null>(
    null,
  );

  const isMutating = Boolean(
    useIsMutating({
      mutationKey: [MUTATION_KEYS.sendRequest, conversationId],
    }),
  );

  const { mutate: sendRequest } = useSendRequest(conversationId);
  const { data: models, isLoading: isLoadingModels } = useListModels();

  const { isModalOpen, handleConfirm, handleCancel } =
    useNavigationBlocker(isMutating);

  const {
    data,
    isLoading: isLoadingMessages,
    error,
    isError,
  } = useGetConversation({
    conversationId,
    enabled: (!draftMessage || firstMessageSent.current) && !isMutating,
  });

  const messages = data?.messages || [];

  // Only a conversation that never loaded leaves the page: a failed background
  // read (the poll of a running turn) keeps the data it had.
  useEffect(() => {
    if (isError && !data) {
      navigate(routes.EMPTY_CHAT.path);
    }
  }, [isError, error, data]);

  const {
    scrollContainerRef,
    scrollButtonRef,
    messagesEndRef,
    scrollToBottom,
  } = useScrollToBottom(!!messages.length || isMutating, !isMutating);

  useEffect(() => {
    if (!isMutating && conversationId) {
      removePendingConversation(conversationId);
    }

    return () => {
      if (conversationId && isMutating) {
        setPendingConversation(conversationId);
      }
    };
  }, [
    isMutating,
    conversationId,
    removePendingConversation,
    setPendingConversation,
  ]);

  useEffect(() => {
    firstMessageSent.current = false;

    // Scroll to bottom instantly when switching conversations
    scrollToBottom("auto");
    const draft = localStorage.getItem(LOCAL_STORAGE_DRAFT_NEW_CONVERSATION);
    if (draft) {
      setDraftMessage(parseDraftNewConversation(draft));
    }
  }, [conversationId, messages.length]);

  useEffect(() => {
    if (!conversationId) return;
    void prefetchTokenUsage(queryClient);
  }, [conversationId, queryClient]);

  const handleSendRequest = useCallback(
    (
      input: string,
      attachments?: ImageAttachment[],
      sentDocuments?: SentDocuments,
      documentFiles?: File[],
    ) => {
      if (!conversationId) return;

      const settings = readStoredSettings();
      const modelSelection = reconcileModelSelection(
        getStoredModelSelection(models),
        models,
      );

      sendRequest({
        query: input,
        conversationId,
        settings: { ...adaptSettingsForRequest(settings) },
        modelSelection,
        models,
        attachments,
        sentDocuments,
        documentFiles,
      });
    },
    [sendRequest, conversationId, models],
  );

  useEffect(() => {
    if (draftMessage && !firstMessageSent.current && !isMutating) {
      firstMessageSent.current = true;
      localStorage.removeItem(LOCAL_STORAGE_DRAFT_NEW_CONVERSATION);
      setDraftMessage(null);
      handleSendRequest(
        draftMessage.input,
        draftMessage.attachments,
        draftMessage.sentDocuments,
        // A new chat's staged documents: they wait in memory for this send.
        conversationId ? takePendingDocuments(conversationId) : undefined,
      );
    }
  }, [draftMessage, isMutating, handleSendRequest, conversationId]);

  const resumeTurn = useCallback(
    (turn: PendingTurn<ReturnType<typeof adaptSettingsForRequest>>) =>
      sendRequest({ ...turn, conversationId, models }),
    [sendRequest, conversationId, models],
  );
  useResumePendingTurn(
    conversationId,
    Boolean(data) && !isLoadingModels && !isMutating && !draftMessage,
    resumeTurn,
  );

  const { mutate: retryRequest } = useRetry({
    message_id: messages?.[messages.length - 1]?.id,
    conversationId,
  });

  const lastMessage = messages?.[messages.length - 1];
  const isStopped = Boolean(data?.stopped || lastMessage?.stopped);
  const isRetry = !lastMessage?.output && !isStopped;
  // A turn the backend still generates after a reload: no stream of this page
  // feeds it, so it is neither a failure to retry nor a composer to unlock.
  const runningTurn = useRunningTurn(data, conversationId, () =>
    queryClient.invalidateQueries({
      queryKey: [QUERY_KEYS.conversation, conversationId],
    }),
  );
  const runningMessageId = isMutating ? null : runningTurn;
  const isRunning = runningMessageId !== null;
  // Background reads (the poll, the settle read) never turn Send into Stop:
  // the send in flight or the running turn decides.
  const isLoading = isMutating || isLoadingMessages || isRunning;
  // Retry visibility must not depend on background refetch state: gating it on
  // isFetchingMessages hid the button behind every conversation refetch while
  // isRetry kept the composer locked, leaving no way out short of a reload.
  // It does require a persisted message id, though: right after a failure the
  // cache still holds the optimistic temp-/srv- entry, and a retry POST with
  // that id would 404.
  const lastMessageIsPersisted = Boolean(
    lastMessage?.id &&
      !lastMessage.id.startsWith("temp-") &&
      !lastMessage.id.startsWith("srv-"),
  );
  const showRetry =
    isRetry && !isMutating && !isRunning && lastMessageIsPersisted;

  return (
    <div className="flex h-full w-full flex-col bg-natural-900 in-data-[theme=light]:bg-(--color-chat-ground) relative">
      <div className="flex-none">
        <ChatHeader />
      </div>

      {/* Scroll container - always present */}
      <div
        ref={scrollContainerRef}
        className="flex-1 overflow-y-auto px-[2cqw] @sm:px-[3cqw] @md:px-[10cqw] @lg:px-[10cqw] @xl:px-[15cqw] @5xl:px-[14cqw] @7xl:px-[12cqw] @8xl:px-[15cqw] @9xl:px-[18cqw] @10xl:px-[20cqw] pt-4 @md:pt-8 pb-4 @md:pb-8"
      >
        {isLoadingMessages && !firstMessageSent.current ? (
          <MessageSkeleton />
        ) : (
          <div>
            <MessageList
              messages={messages || []}
              isSending={isMutating}
              isError={showRetry}
              runningMessageId={runningMessageId}
              scrollContainerRef={scrollContainerRef}
              onRetry={() => {
                if (showRetry) {
                  retryRequest({
                    message_id: messages?.[messages.length - 1]?.id,
                    conversationId,
                  });
                }
              }}
            />
            <div ref={messagesEndRef} />
          </div>
        )}
      </div>

      <div
        className={`flex-none p-4 @md:p-8 px-[2cqw] @sm:px-[3cqw] @md:px-[10cqw] @lg:px-[10cqw] @xl:px-[15cqw] @5xl:px-[14cqw] @7xl:px-[12cqw] @8xl:px-[15cqw] @9xl:px-[18cqw] @10xl:px-[20cqw] relative w-full${
          // Phone: the slot the empty chat uses (16 px sides, 24 px under the composer, which is
          // where the one-line notice sits), so the composer does not move on the first send.
          MOBILE_COMPOSER_ENABLED ? " max-md:px-4! max-md:pt-2! max-md:pb-6!" : ""
        }`}
      >
        <div
          ref={scrollButtonRef}
          data-testid="chat-scroll-to-bottom"
          onClick={() => scrollToBottom()}
          className="absolute top-[-50px] left-1/2 transform -translate-x-1/2 cursor-pointer w-10 h-10 bg-primary-500 hover:bg-primary-900 text-natural-200 hover:text-natural-50 rounded-full shadow-lg border-[1px] border-primary-400 transition-all duration-200 ease-in-out z-10 flex items-center justify-center opacity-0 pointer-events-none data-[show-scroll-button=true]:opacity-100 data-[show-scroll-button=true]:pointer-events-auto"
          data-show-scroll-button="false"
        >
          <FontAwesomeIcon icon={faChevronDown} className="size-4" />
        </div>
        {/* A failed last turn must not lock the composer: the user can retry
            the failed message or simply move on with a new one. Background
            refetches (isFetchingMessages) must not lock it either. */}
        <MessageInput
          sendRequest={handleSendRequest}
          isLoading={isLoading}
          disabled={isMutating || isLoadingMessages || isRunning}
          showDisclaimer={messages.some((message) => Boolean(message.output))}
        />
      </div>

      <StopRequestWarningDialog
        isModalOpen={isModalOpen}
        onOpenChange={handleCancel}
        handleConfirm={handleConfirm}
      />
    </div>
  );
};
