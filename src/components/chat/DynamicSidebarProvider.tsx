import {
  createContext,
  useContext,
  useState,
  useCallback,
  type ReactNode,
} from "react";
import { useIsMobile } from "@/hooks/useIsMobile";
import type { AgenticTraceStep, Document as AppDocument } from "@/types";
import { AgenticTrace } from "./AgenticTrace";
import { SettingsForm } from "./SettingsForm";
import { Sources } from "./Sources";
import { SharedCollections } from "./SharedCollections";
import { MyCollections } from "./MyCollections";
import { SharedToolkits } from "./SharedToolkits";
import { SandboxExplorer } from "./SandboxExplorer";
import {
  PRIVATE_COLLECTIONS_ENABLED,
  SANDBOX_EXPLORER_ENABLED,
  TOOLKITS_ENABLED,
} from "@/utilities/features";

export type SidebarContentType =
  | "settings"
  | "sources"
  | "trace"
  | "shared-collections"
  | "my-collections"
  | "toolkits"
  | "sandbox";

export type SidebarContent = {
  type: SidebarContentType;
  props?: {
    sources?: AppDocument[];
    trace?: AgenticTraceStep[];
    // The user message a trace answered, for the trace panel header.
    question?: string;
    // The answer's metadata and stopped flag, for the trace panel total.
    metadata?: unknown;
    stopped?: boolean;
    messageId?: string;
    // The conversation whose sandbox and files the sandbox panel shows.
    conversationId?: string;
  };
};

const MESSAGE_SCOPED_SIDEBARS = new Set<SidebarContentType>([
  "sources",
  "trace",
]);

// The flagged panels render nothing when their feature is off, and the
// close control lives inside the panel, so opening the shell on one would
// leave a blank drawer with no way to dismiss it.
const isPanelEnabled = (type: SidebarContentType): boolean => {
  if (type === "my-collections") return PRIVATE_COLLECTIONS_ENABLED;
  if (type === "toolkits") return TOOLKITS_ENABLED;
  if (type === "sandbox") return SANDBOX_EXPLORER_ENABLED;
  return true;
};

type SidebarContextType = {
  isOpenDynamicSidebar: boolean;
  isOpenConversationsSidebar: boolean;
  isMobile: boolean;
  content: SidebarContent | null;
  pendingConversations: Set<string>;
  openDynamicSidebar: (content: SidebarContent) => void;
  closeDynamicSidebar: () => void;
  renderSidebarContent: () => ReactNode;
  toggleConversationsSidebar: () => void;
  setPendingConversation: (conversationId: string) => void;
  removePendingConversation: (conversationId: string) => void;
  isConversationPending: (conversationId: string) => boolean;
};

const SidebarContext = createContext<SidebarContextType | undefined>(undefined);

type SidebarProviderProps = {
  children: ReactNode;
};

export const DynamicSidebarProvider = ({ children }: SidebarProviderProps) => {
  const isMobile = useIsMobile();
  const [isOpenDynamicSidebar, setIsOpenDynamicSidebar] = useState(false);
  const [isOpenConversationsSidebar, setIsOpenConversationsSidebar] = useState(
    !isMobile
  );
  const [content, setContent] = useState<SidebarContent | null>(null);
  const [pendingConversations, setPendingConversationsState] = useState<
    Set<string>
  >(new Set());

  const closeDynamicSidebar = useCallback(() => {
    setIsOpenDynamicSidebar(false);
    setContent(null);
  }, []);

  const openDynamicSidebar = useCallback(
    (newContent: SidebarContent) => {
      if (!isPanelEnabled(newContent.type)) return;

      if (
        content?.type === newContent.type &&
        isOpenDynamicSidebar &&
        !MESSAGE_SCOPED_SIDEBARS.has(newContent.type)
      ) {
        closeDynamicSidebar();
        return;
      }

      // Otherwise, open the new sidebar
      if (isMobile) {
        setIsOpenConversationsSidebar(false);
      }
      setContent(newContent);
      setIsOpenDynamicSidebar(true);
    },
    [content?.type, isOpenDynamicSidebar, isMobile, closeDynamicSidebar]
  );

  const toggleConversationsSidebar = useCallback(() => {
    setIsOpenConversationsSidebar(!isOpenConversationsSidebar);
  }, [isOpenConversationsSidebar]);

  const setPendingConversation = useCallback((conversationId: string) => {
    setPendingConversationsState((prev) => new Set([...prev, conversationId]));
  }, []);

  const removePendingConversation = useCallback((conversationId: string) => {
    setPendingConversationsState((prev) => {
      const newSet = new Set(prev);
      newSet.delete(conversationId);
      return newSet;
    });
  }, []);

  const isConversationPending = useCallback(
    (conversationId: string) => {
      return pendingConversations.has(conversationId);
    },
    [pendingConversations]
  );

  const renderSidebarContent = () => {
    if (!content) return null;

    switch (content.type) {
      case "settings":
        return <SettingsForm onToggle={closeDynamicSidebar} />;
      case "sources":
        return (
          <Sources
            onToggle={closeDynamicSidebar}
            sources={content.props?.sources || []}
            messageId={content.props?.messageId}
          />
        );
      case "trace":
        return (
          // Keyed by message: the panel keeps per-step open state, which
          // must not carry over to another message's trace.
          <AgenticTrace
            key={content.props?.messageId}
            onToggle={closeDynamicSidebar}
            trace={content.props?.trace || []}
            question={content.props?.question}
            metadata={content.props?.metadata}
            stopped={content.props?.stopped}
          />
        );
      case "shared-collections":
        return <SharedCollections onToggle={closeDynamicSidebar} />;
      // Both panels stay reachable as a type so nothing else has to change.
      // openDynamicSidebar already refuses a flagged-off one, so these two are
      // the second line of defence rather than the only one.
      case "my-collections":
        return isPanelEnabled("my-collections") ? (
          <MyCollections onToggle={closeDynamicSidebar} />
        ) : null;
      case "toolkits":
        return isPanelEnabled("toolkits") ? (
          <SharedToolkits onToggle={closeDynamicSidebar} />
        ) : null;
      case "sandbox":
        return isPanelEnabled("sandbox") ? (
          <SandboxExplorer
            key={content.props?.conversationId}
            onToggle={closeDynamicSidebar}
            conversationId={content.props?.conversationId}
          />
        ) : null;
      default:
        return null;
    }
  };

  const contextValue: SidebarContextType = {
    isOpenDynamicSidebar,
    isOpenConversationsSidebar,
    isMobile,
    content,
    pendingConversations,
    openDynamicSidebar,
    closeDynamicSidebar,
    renderSidebarContent,
    toggleConversationsSidebar,
    setPendingConversation,
    removePendingConversation,
    isConversationPending,
  };

  return (
    <SidebarContext.Provider value={contextValue}>
      {children}
    </SidebarContext.Provider>
  );
};
// Custom hook to use the sidebar context
export const useSidebar = () => {
  const context = useContext(SidebarContext);
  if (context === undefined) {
    throw new Error("useSidebar must be used within a SidebarProvider");
  }
  return context;
};
