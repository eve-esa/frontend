import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faArrowLeft } from "@fortawesome/free-solid-svg-icons";
import { useLocation, useNavigate } from "react-router-dom";
import { ToolkitsBrowser } from "@/components/chat/ToolkitsBrowser";
import { ProfileRequiredGate } from "@/components/profile/ProfileRequiredGate";

/**
 * `/toolkits`, with FEATURE_TOOLKITS_BROWSER on (router.tsx). It fills the whole
 * window: it sits outside the chat layout, so neither the conversations sidebar
 * nor the side panel shows. Back returns to the page the user came from, or to
 * a new chat when /toolkits was opened directly.
 */
export const ToolkitsPage = () => {
  const navigate = useNavigate();
  const location = useLocation();
  // "default" is the key of the first entry the app loaded: nothing to go back to.
  const goBack = () => (location.key === "default" ? navigate("/") : navigate(-1));

  return (
    <div className="flex h-[100dvh] w-screen flex-col overflow-y-auto bg-natural-900 in-data-[theme=light]:bg-(--color-chat-ground)">
      <div className="flex flex-none items-center px-4 pt-3 md:px-8">
        <button
          type="button"
          data-testid="toolkits-back"
          onClick={goBack}
          className="flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm text-natural-200 transition-colors hover:bg-primary-700 hover:text-natural-50"
        >
          <FontAwesomeIcon icon={faArrowLeft} className="h-3 w-3" />
          Back
        </button>
      </div>
      {/* The page scrolls as a whole, so the browser's toolbar sticks to its top. */}
      <div className="flex flex-1 flex-col">
        <ToolkitsBrowser />
      </div>
      {/* The chat layout mounts this; this page is outside it. */}
      <ProfileRequiredGate tourRunning={false} />
    </div>
  );
};
