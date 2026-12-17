import { Skeleton } from "@/components/ui/Skeleton";
import { Switch } from "@/components/ui/Switch";
import useInfinityLoading from "@/hooks/useInfinityLoading";
import type { McpServerPublic } from "@/services/useGetMcpServers";
import {
  useMcpAutoMode,
  useMcpServerSelection,
} from "@/hooks/useMcpServerSelection";
import { McpAttributionButton } from "./McpServerAttribution";
import { McpServerTools } from "./McpServerTools";
import { isBlockedByCredentials } from "@/utilities/toolkitCredentials";
import { ToolkitCredentialsLink } from "./ToolkitCredentialsLink";

type SharedToolkitsListProps = {
  isLoading: boolean;
  isFetchingNextPage: boolean;
  serversList: McpServerPublic[];
  fetchNextPage: () => void;
  hasNextPage: boolean;
};

export const SharedToolkitsList = ({
  isLoading,
  isFetchingNextPage,
  serversList,
  fetchNextPage,
  hasNextPage,
}: SharedToolkitsListProps) => {
  const [serversEndRef] = useInfinityLoading({
    fetchFunction: fetchNextPage,
    dependencies: [hasNextPage],
  });
  // The toggles here and in the toolkits browser are where MCP servers get selected. They write
  // to the shared `mcp_servers` storage (utilities/mcpServers.ts), which is
  // what useSendRequest reads to fill `public_mcp_servers`. With nothing stored
  // the default applies, so eve_retrieval starts switched on. The toolkits
  // browser edits the same choice, and the hook keeps both in step.
  const { isSelected, toggle: toggleServer } = useMcpServerSelection();
  // Auto (set in the toolkits browser): the agent picks, so the switches are greyed out.
  const { auto } = useMcpAutoMode();

  if (isLoading) {
    return (
      <div className="flex flex-col gap-8">
        <Skeleton className="w-full h-6" />
        <Skeleton className="w-full h-6" />
        <Skeleton className="w-full h-6" />
      </div>
    );
  }

  return (
    <div className="flex w-full min-w-0 flex-col gap-8">
      {auto && (
        <p
          data-testid="toolkits-auto-note"
          className="rounded-lg border border-success-200/50 bg-success-200/10 px-3 py-2 text-xs text-natural-100"
        >
          Auto is on: the assistant picks among all these toolkits. Turn it off in the full screen
          toolkits view to choose yourself.
        </p>
      )}
      {serversList.map((server) => {
        const blocked = isBlockedByCredentials(server);
        return (
          <div
            className={`flex min-w-0 flex-col gap-4${auto ? " opacity-50 grayscale" : ""}`}
            key={server.id ?? server.name}
            data-testid="toolkit-item"
          >
            <div className="flex min-w-0 items-center gap-2">
              <Switch
                data-testid={`toolkit-switch-${server.name}`}
                checked={!blocked && (auto || isSelected(server.name))}
                disabled={blocked || auto}
                aria-disabled={blocked || auto}
                onCheckedChange={() => toggleServer(server.name)}
              />
              <span
                data-testid="toolkit-name"
                className="min-w-0 flex-1 break-words leading-none 3xl:text-3xl font-semibold text-natural-50"
              >
                {server.name}
              </span>
              <McpAttributionButton
                attribution={server.attribution}
                serverName={server.name}
              />
            </div>
            {server.description && (
              <p className="break-words text-xs 3xl:text-xl text-natural-200">
                {server.description}
              </p>
            )}
            <ToolkitCredentialsLink server={server} />
            <McpServerTools server={server} />
          </div>
        );
      })}
      {hasNextPage && <div ref={serversEndRef} />}
      {isFetchingNextPage && <Skeleton className="w-full h-6" />}
    </div>
  );
};
