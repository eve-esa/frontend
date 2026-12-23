import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { faScrewdriverWrench } from "@fortawesome/free-solid-svg-icons";
import {
  Menubar,
  MenubarContent,
  MenubarItem,
  MenubarMenu,
  MenubarTrigger,
} from "@/components/ui/Menubar";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useSidebar } from "./DynamicSidebarProvider";
import { Tooltip } from "../ui/Tooltip";
import { useTour } from "@/components/onboarding/TourContext";
import { cn } from "@/lib/utils";
import { useGetMcpServers } from "@/services/useGetMcpServers";
import {
  setBlockedMcpServerNames,
  setKnownMcpServerNames,
} from "@/utilities/mcpServers";
import { isBlockedByCredentials } from "@/utilities/toolkitCredentials";
import {
  enabledToolkits,
  shouldShowToolkitsEntry,
  TOOLKITS_PATH,
} from "@/utilities/toolkits";
import { TOOLKITS_BROWSER_ENABLED } from "@/utilities/features";

type ToolkitsMenuBarProps = {
  isOpen: boolean;
  className?: string;
  /** Runs after the menu navigates to a page, so a phone drawer can close behind the user. */
  onNavigate?: () => void;
};

export const ToolkitsMenuBar = ({
  isOpen,
  className,
  onNavigate,
}: ToolkitsMenuBarProps) => {
  const { openDynamicSidebar, content, isOpenDynamicSidebar } = useSidebar();
  const { isRunning } = useTour();
  const { data, isPending, isError } = useGetMcpServers();
  // A mouse pick must not hand focus back to the trigger: the browser then
  // matches :focus-visible and paints the light focus ring on the open item.
  // A keyboard close keeps the focus return, and with it the ring.
  const closedByPointer = useRef(false);
  const navigate = useNavigate();

  // Feeds the send path: a toolkit that needs credentials the user has not set is
  // not sent with a turn. Runs before the early return below, this entry is always mounted.
  const pages = data?.pages;
  useEffect(() => {
    setKnownMcpServerNames(enabledToolkits(pages).map((server) => server.name));
    setBlockedMcpServerNames(
      enabledToolkits(pages)
        .filter(isBlockedByCredentials)
        .map((server) => server.name)
    );
  }, [pages]);

  const isToolkitsSidebarOpen =
    isOpenDynamicSidebar && content?.type === "toolkits";

  // The catalog is per environment, so whether this entry belongs in the sidebar
  // is a runtime question, not a build-time one: the release artifact is promoted
  // unchanged from dev to production. See utilities/toolkits for why a failed
  // request still shows the entry.
  if (
    !shouldShowToolkitsEntry({
      isPending,
      isError,
      enabledCount: enabledToolkits(data?.pages).length,
    })
  ) {
    return null;
  }

  const triggerContent = (
    <MenubarTrigger
      data-testid="sidebar-toolkits"
      className={`flex items-center gap-2 rounded-lg p-2 text-natural-50 cursor-pointer ${
        isToolkitsSidebarOpen
          ? "bg-primary-600/60 in-data-[theme=light]:bg-highlight text-natural-50"
          : "hover:bg-highlight hover:text-natural-50"
      } ${className}`}
    >
      <FontAwesomeIcon icon={faScrewdriverWrench} className="w-4 h-4" />

      {isOpen && (
        <span className="text-lg truncate line-height-[1.4rem] tracking-wider min-w-0 text-left">
          <span className="whitespace-nowrap mt-[2px] overflow-hidden text-ellipsis text-md">
            Toolkits
          </span>
        </span>
      )}
    </MenubarTrigger>
  );

  return (
    <Menubar>
      <MenubarMenu {...(isRunning && { open: isRunning })}>
        {!isOpen ? (
          <Tooltip
            side="right"
            disableClick={true}
            content={<>Toolkits</>}
            className="max-w-[280px] md:max-w-[350px]"
          >
            <div className="inline-block">{triggerContent}</div>
          </Tooltip>
        ) : (
          triggerContent
        )}

        <MenubarContent
          side="bottom"
          className="flex flex-col gap-1"
          onPointerDown={() => {
            closedByPointer.current = true;
          }}
          onKeyDown={() => {
            closedByPointer.current = false;
          }}
          onCloseAutoFocus={(event) => {
            if (closedByPointer.current) event.preventDefault();
            closedByPointer.current = false;
          }}
        >
          {TOOLKITS_BROWSER_ENABLED && (
            <MenubarItem
              data-testid="sidebar-toolkits-browse"
              onClick={() => {
                navigate(TOOLKITS_PATH);
                onNavigate?.();
              }}
            >
              <span>Browse all toolkits</span>
            </MenubarItem>
          )}
          <MenubarItem
            data-testid="sidebar-toolkits-shared"
            onClick={() => openDynamicSidebar({ type: "toolkits" })}
            className={cn(
              content?.type === "toolkits" && "bg-primary-500 text-natural-50"
            )}
          >
            <span>Shared toolkits</span>
          </MenubarItem>
        </MenubarContent>
      </MenubarMenu>
    </Menubar>
  );
};
