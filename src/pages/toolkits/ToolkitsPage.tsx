import { ChatHeader } from "@/components/chat/ChatHeader";
import { ToolkitsBrowser } from "@/components/chat/ToolkitsBrowser";

/**
 * `/toolkits`, with FEATURE_TOOLKITS_BROWSER on (router.tsx). A page of its own,
 * like Artifacts: it has a URL, works with the back button, and keeps the app's
 * header and sidebar. Opened from the Toolkits menu and the Shared toolkits panel.
 */
export const ToolkitsPage = () => (
  <div className="flex h-full w-full flex-col bg-natural-900">
    <div className="flex-none">
      <ChatHeader />
    </div>
    <div className="flex min-h-0 flex-1 flex-col">
      <ToolkitsBrowser />
    </div>
  </div>
);
