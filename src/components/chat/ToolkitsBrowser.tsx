import { useEffect, useState, type ReactNode } from "react";
import { useQueries } from "@tanstack/react-query";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faArrowLeft,
  faChevronRight,
  faMagnifyingGlass,
  faWandMagicSparkles,
} from "@fortawesome/free-solid-svg-icons";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/Dialog";
import { Skeleton } from "@/components/ui/Skeleton";
import { Switch } from "@/components/ui/Switch";
import { Tooltip } from "@/components/ui/Tooltip";
import { ExpandablePlainText } from "@/components/ui/ExpandablePlainText";
import { cn } from "@/lib/utils";
import {
  useMcpAutoMode,
  useMcpServerSelection,
} from "@/hooks/useMcpServerSelection";
import api from "@/services/axios";
import { QUERY_KEYS } from "@/services/keys";
import type { McpServerDetail, McpTool } from "@/services/useGetMcpServer";
import {
  useGetMcpServers,
  type McpServerPublic,
} from "@/services/useGetMcpServers";
import { enabledToolkits } from "@/utilities/toolkits";
import { isBlockedByCredentials } from "@/utilities/toolkitCredentials";
import { McpAttributionButton } from "./McpServerAttribution";
import { ToolkitCredentialsLink } from "./ToolkitCredentialsLink";

type StatusFilter = "all" | "on" | "off";

type ToolsState = {
  tools: McpTool[];
  isLoading: boolean;
  /** Set when the toolkit could not be reached: its tools are unknown, not absent. */
  error: string | null;
};

type ToolkitsBrowserProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

const toolName = (tool: McpTool) => tool.name?.trim() || "Unnamed tool";
const toolDescription = (tool: McpTool) =>
  tool.description?.trim() || "No description available";

const matches = (text: string | null | undefined, q: string) =>
  !!text && text.toLowerCase().includes(q);

const toolMatches = (tool: McpTool, q: string) =>
  matches(tool.name, q) || matches(tool.description, q);

/** Marks every occurrence of the query in the text. */
const Highlight = ({ text, query }: { text: string; query: string }) => {
  if (!query) return <>{text}</>;
  const lower = text.toLowerCase();
  const parts: ReactNode[] = [];
  let from = 0;
  let at = lower.indexOf(query);
  while (at !== -1) {
    if (at > from) parts.push(text.slice(from, at));
    parts.push(
      <mark
        key={at}
        className="rounded-sm bg-success-200/30 px-0.5 text-natural-50"
      >
        {text.slice(at, at + query.length)}
      </mark>
    );
    from = at + query.length;
    at = lower.indexOf(query, from);
  }
  if (from < text.length) parts.push(text.slice(from));
  return <>{parts}</>;
};

/**
 * Every toolkit as a card with its tools, in a near full screen dialog. The side
 * panel gets cramped past a handful of toolkits; this view has room for a grid,
 * a keyword search across toolkits and tools, and a detail page per toolkit.
 * The switches edit the same choice as the side panel (useMcpServerSelection).
 */
export const ToolkitsBrowser = ({ open, onOpenChange }: ToolkitsBrowserProps) => {
  const { data, isLoading, isError, hasNextPage, isFetchingNextPage, fetchNextPage } =
    useGetMcpServers();
  const { isSelected, toggle, setMany } = useMcpServerSelection();
  // Auto: the agent gets every usable toolkit, so the switches, filters and bulk
  // buttons are greyed out. The user's own choice is kept for when auto goes off.
  const { auto, setAuto } = useMcpAutoMode();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [detailName, setDetailName] = useState<string | null>(null);

  // The browser searches the whole catalog, so it loads every page, not only
  // the ones the side panel scrolled to.
  useEffect(() => {
    if (open && hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [open, hasNextPage, isFetchingNextPage, fetchNextPage]);

  const servers = enabledToolkits(data?.pages);

  // Same cache entries as the side panel's per-toolkit tool list.
  const detailQueries = useQueries({
    queries: servers.map((server) => ({
      queryKey: [QUERY_KEYS.mcpServer, server.id],
      queryFn: async (): Promise<McpServerDetail> =>
        (await api.get(`/mcp-servers/${server.id}`)).data,
      enabled: open && !!server.id,
      staleTime: 5 * 60 * 1000,
    })),
  });

  const toolsByName = new Map<string, ToolsState>();
  servers.forEach((server, i) => {
    const q = detailQueries[i];
    toolsByName.set(server.name, {
      tools: q?.data?.tools ?? [],
      isLoading: !!server.id && (q?.isLoading ?? true),
      error: q?.isError
        ? "Unable to load tools for this toolkit."
        : (q?.data?.tools_error ?? null),
    });
  });

  const q = query.trim().toLowerCase();
  const isOn = (server: McpServerPublic) =>
    !isBlockedByCredentials(server) && isSelected(server.name);

  const shownStatus: StatusFilter = auto ? "all" : status;
  const filtered = servers.filter((server) => {
    if (shownStatus === "on" && !isOn(server)) return false;
    if (shownStatus === "off" && isOn(server)) return false;
    if (!q) return true;
    return (
      matches(server.name, q) ||
      matches(server.description, q) ||
      matches(server.provider, q) ||
      (toolsByName.get(server.name)?.tools ?? []).some((t) => toolMatches(t, q))
    );
  });

  const totalTools = [...toolsByName.values()].reduce(
    (n, t) => n + t.tools.length,
    0
  );
  const onCount = servers.filter(isOn).length;
  const usableCount = servers.filter((s) => !isBlockedByCredentials(s)).length;
  // Enable all / Disable all act on the toolkits shown, so a search narrows them. A toolkit
  // blocked by missing credentials cannot be switched on from here, as with its own switch.
  const switchable = filtered.filter((s) => !isBlockedByCredentials(s));
  const canEnable = !auto && switchable.some((s) => !isOn(s));
  const canDisable = !auto && filtered.some(isOn);
  const narrowed = filtered.length !== servers.length;
  const bulkLabel = (verb: string) =>
    narrowed ? `${verb} ${filtered.length} shown` : `${verb} all`;
  const detail = servers.find((s) => s.name === detailName) ?? null;

  const handleOpenChange = (next: boolean) => {
    if (!next) setDetailName(null);
    onOpenChange(next);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        data-testid="toolkits-browser"
        className="flex h-[calc(100dvh-3rem)] w-[calc(100vw-3rem)] max-w-none flex-col gap-0 overflow-hidden p-0 sm:max-w-none"
        // The search box takes focus instead of the first switch.
        onOpenAutoFocus={(event) => event.preventDefault()}
      >
        <header className="flex-none border-b border-primary-400/60 px-6 pt-6 pb-5 md:px-10 md:pt-8">
          <p className="text-xs uppercase tracking-[0.2em] text-natural-200">
            Earth Virtual Expert
          </p>
          <DialogTitle className="mt-2 text-2xl md:text-3xl font-semibold">
            Toolkits
          </DialogTitle>
          <DialogDescription className="mt-2 max-w-3xl text-sm text-natural-200 font-['NotesESA'] leading-6">
            MCP servers expose tools the assistant can call during a
            conversation. Switch a toolkit on to include it when you send a
            prompt, or open it to read what each of its tools does.
          </DialogDescription>

          <div className="mt-5 grid grid-cols-3 overflow-hidden rounded-lg border border-primary-400/60 md:max-w-xl">
            <Stat value={servers.length} label="Toolkits" />
            <Stat value={totalTools} label="Tools" />
            <Stat
              value={auto ? usableCount : onCount}
              label={auto ? "Agent picks from" : "Switched on"}
            />
          </div>

          <div className="mt-5 flex flex-col gap-3 md:flex-row md:items-center">
            <label className="relative flex-1">
              <FontAwesomeIcon
                icon={faMagnifyingGlass}
                className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-natural-200"
              />
              <input
                autoFocus
                type="search"
                data-testid="toolkits-browser-search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search toolkits and tools…"
                aria-label="Search toolkits and tools"
                className="h-12 w-full rounded-lg border border-control bg-primary-700 pr-4 pl-11 text-base text-natural-50 outline-none placeholder:text-natural-200/70 focus:border-focus"
              />
            </label>
            <div className="flex gap-2" role="tablist" aria-label="Filter">
              {(["all", "on", "off"] as const).map((s) => (
                <Chip
                  key={s}
                  disabled={auto}
                  active={shownStatus === s}
                  onClick={() => setStatus(s)}
                  count={
                    s === "all"
                      ? servers.length
                      : s === "on"
                        ? onCount
                        : servers.length - onCount
                  }
                >
                  {s === "all" ? "All" : s === "on" ? "On" : "Off"}
                </Chip>
              ))}
            </div>
            <Tooltip
              content="EVE picks the toolkits for each message."
              side="bottom"
              disableClick
            >
              <button
                type="button"
                data-testid="toolkits-browser-auto"
                aria-pressed={auto}
                onClick={() => setAuto(!auto)}
                className={cn(
                  "flex h-12 cursor-pointer items-center gap-2 rounded-full border px-4 text-sm transition-colors",
                  auto
                    ? "border-success-200 bg-success-200 text-primary-900"
                    : "border-primary-400 text-natural-100 hover:bg-primary-700"
                )}
              >
                <FontAwesomeIcon icon={faWandMagicSparkles} className="h-3.5 w-3.5" />
                Auto
              </button>
            </Tooltip>
          </div>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-6 md:px-10">
          {detail ? (
            <ToolkitDetail
              server={detail}
              tools={toolsByName.get(detail.name)!}
              query={q}
              on={isOn(detail)}
              auto={auto}
              onToggle={() => toggle(detail.name)}
              onBack={() => setDetailName(null)}
            />
          ) : isLoading ? (
            <Grid>
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <Skeleton key={i} className="h-56 w-full rounded-lg" />
              ))}
            </Grid>
          ) : isError ? (
            <p className="text-sm text-natural-200">Could not load the toolkits</p>
          ) : (
            <>
              {auto && (
                <p
                  data-testid="toolkits-browser-auto-note"
                  className="mb-4 rounded-lg border border-success-200/50 bg-success-200/10 px-4 py-3 text-sm text-natural-100"
                >
                  <strong className="font-semibold">Auto is on.</strong> The assistant can use
                  every toolkit below and picks the tools it needs for each message. Turn Auto off
                  to choose toolkits yourself; your choice is kept.
                </p>
              )}
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-natural-200">
                  Showing {filtered.length} of {servers.length} toolkits
                  {q ? ` matching “${query.trim()}”` : ""}
                </p>
                <div className="flex gap-2">
                  <BulkButton
                    testId="toolkits-browser-enable-all"
                    disabled={!canEnable}
                    onClick={() => setMany(switchable.map((s) => s.name), true)}
                  >
                    {bulkLabel("Enable")}
                  </BulkButton>
                  <BulkButton
                    testId="toolkits-browser-disable-all"
                    disabled={!canDisable}
                    onClick={() => setMany(filtered.map((s) => s.name), false)}
                  >
                    {bulkLabel("Disable")}
                  </BulkButton>
                </div>
              </div>
              {filtered.length === 0 ? (
                <p className="py-16 text-center text-natural-200">
                  No toolkits match your search.
                </p>
              ) : (
                <Grid>
                  {filtered.map((server) => (
                    <ToolkitCard
                      key={server.id ?? server.name}
                      server={server}
                      tools={toolsByName.get(server.name)!}
                      query={q}
                      on={isOn(server)}
                      auto={auto}
                      onToggle={() => toggle(server.name)}
                      onOpen={() => setDetailName(server.name)}
                    />
                  ))}
                </Grid>
              )}
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};

const Stat = ({ value, label }: { value: number; label: string }) => (
  <div className="border-r border-primary-400/60 px-4 py-3 last:border-r-0">
    <strong className="block text-xl font-semibold text-natural-50">{value}</strong>
    <span className="text-xs uppercase tracking-wider text-natural-200">{label}</span>
  </div>
);

const Chip = ({
  active,
  disabled = false,
  count,
  onClick,
  children,
}: {
  active: boolean;
  disabled?: boolean;
  count: number;
  onClick: () => void;
  children: ReactNode;
}) => (
  <button
    type="button"
    role="tab"
    aria-selected={active}
    disabled={disabled}
    onClick={onClick}
    className={cn(
      "flex h-12 cursor-pointer items-center gap-2 rounded-full border px-4 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-40",
      active
        ? "border-success-200 bg-success-200/10 text-success-200"
        : "border-primary-400 text-natural-100 hover:bg-primary-700"
    )}
  >
    {children}
    <span className="rounded-full bg-primary-400/50 px-2 py-0.5 text-xs">{count}</span>
  </button>
);

const BulkButton = ({
  testId,
  disabled,
  onClick,
  children,
}: {
  testId: string;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}) => (
  <button
    type="button"
    data-testid={testId}
    disabled={disabled}
    onClick={onClick}
    className="h-9 cursor-pointer rounded-lg border border-primary-400 px-3 text-sm text-natural-100 transition-colors hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
  >
    {children}
  </button>
);

const Grid = ({ children }: { children: ReactNode }) => (
  <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
    {children}
  </div>
);

type ToolkitViewProps = {
  server: McpServerPublic;
  tools: ToolsState;
  query: string;
  on: boolean;
  auto: boolean;
  onToggle: () => void;
};

const ToolkitSwitch = ({
  server,
  on,
  auto,
  onToggle,
}: Omit<ToolkitViewProps, "tools" | "query">) => {
  const blocked = isBlockedByCredentials(server);
  const disabled = blocked || auto;
  return (
    <span className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
      <span className="text-xs text-natural-200">{auto ? "Auto" : on ? "On" : "Off"}</span>
      <Switch
        data-testid={`toolkits-browser-switch-${server.name}`}
        aria-label={`Use ${server.name}`}
        checked={auto ? !blocked : on}
        disabled={disabled}
        aria-disabled={disabled}
        onCheckedChange={onToggle}
      />
    </span>
  );
};

const ToolkitCard = ({
  server,
  tools,
  query,
  on,
  auto,
  onToggle,
  onOpen,
}: ToolkitViewProps & { onOpen: () => void }) => {
  // While searching, the tools that match come first so the card shows why it matched.
  const ordered = query
    ? [
        ...tools.tools.filter((t) => toolMatches(t, query)),
        ...tools.tools.filter((t) => !toolMatches(t, query)),
      ]
    : tools.tools;
  const visible = ordered.slice(0, 4);
  const rest = ordered.length - visible.length;

  return (
    <div
      role="button"
      tabIndex={0}
      data-testid="toolkits-browser-card"
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          onOpen();
        }
      }}
      className={cn(
        "group flex min-w-0 cursor-pointer flex-col gap-3 rounded-lg border bg-primary-700/40 p-5 text-left transition-colors outline-none hover:border-natural-200 focus-visible:ring-2 focus-visible:ring-focus",
        auto
          ? "border-primary-400/60 opacity-50 grayscale hover:opacity-80"
          : on
            ? "border-success-200/60"
            : "border-primary-400/60"
      )}
    >
      <div className="flex min-w-0 items-start justify-between gap-3">
        <h3 className="min-w-0 break-words text-lg font-semibold leading-tight text-natural-50">
          <Highlight text={server.name} query={query} />
        </h3>
        <ToolkitSwitch server={server} on={on} auto={auto} onToggle={onToggle} />
      </div>
      {server.provider && (
        <span className="w-fit rounded-full border border-primary-400 px-2.5 py-0.5 text-[11px] uppercase tracking-wider text-natural-200">
          {server.provider}
        </span>
      )}
      {server.description && (
        <p className="line-clamp-3 text-sm leading-6 text-natural-200">
          <Highlight text={server.description} query={query} />
        </p>
      )}
      <div onClick={(e) => e.stopPropagation()}>
        <ToolkitCredentialsLink server={server} />
      </div>
      <div className="mt-auto flex flex-wrap gap-1.5 pt-1">
        {tools.isLoading ? (
          <Skeleton className="h-6 w-2/3" />
        ) : tools.error ? (
          <span className="text-xs text-natural-200">Tools unknown: toolkit unreachable</span>
        ) : visible.length === 0 ? (
          <span className="text-xs text-natural-200">No tools available</span>
        ) : (
          <>
            {visible.map((tool, i) => (
              <code
                key={`${tool.name}-${i}`}
                className={cn(
                  "rounded bg-primary-800/70 px-2 py-1 text-xs text-natural-100",
                  query && toolMatches(tool, query) && "ring-1 ring-success-200/70"
                )}
              >
                <Highlight text={toolName(tool)} query={query} />
              </code>
            ))}
            {rest > 0 && (
              <code className="rounded bg-primary-800/70 px-2 py-1 text-xs text-natural-200">
                +{rest}
              </code>
            )}
          </>
        )}
      </div>
      <div className="flex items-center justify-between border-t border-primary-400/40 pt-3 text-xs text-natural-200">
        <span>
          {tools.error || tools.isLoading
            ? "—"
            : `${tools.tools.length} tool${tools.tools.length === 1 ? "" : "s"}`}
        </span>
        <span className="flex items-center gap-1 group-hover:text-natural-50">
          Details <FontAwesomeIcon icon={faChevronRight} className="h-3 w-3" />
        </span>
      </div>
    </div>
  );
};

const ToolkitDetail = ({
  server,
  tools,
  query,
  on,
  auto,
  onToggle,
  onBack,
}: ToolkitViewProps & { onBack: () => void }) => {
  const shown = query ? tools.tools.filter((t) => toolMatches(t, query)) : tools.tools;
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <button
        type="button"
        onClick={onBack}
        className="flex w-fit cursor-pointer items-center gap-2 text-sm text-natural-200 hover:text-natural-50"
      >
        <FontAwesomeIcon icon={faArrowLeft} className="h-3 w-3" />
        All toolkits
      </button>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-2">
          <h3 className="break-words text-2xl font-semibold text-natural-50">
            {server.name}
          </h3>
          {server.provider && (
            <span className="w-fit rounded-full border border-primary-400 px-2.5 py-0.5 text-[11px] uppercase tracking-wider text-natural-200">
              {server.provider}
            </span>
          )}
        </div>
        <div className="flex items-center gap-3">
          <McpAttributionButton attribution={server.attribution} serverName={server.name} />
          <ToolkitSwitch server={server} on={on} auto={auto} onToggle={onToggle} />
        </div>
      </div>
      {server.description && (
        <p className="text-sm leading-6 text-natural-200">{server.description}</p>
      )}
      <ToolkitCredentialsLink server={server} />

      <section className="flex flex-col gap-3">
        <h4 className="text-sm uppercase tracking-wider text-natural-200">
          Tools
          {!tools.isLoading && !tools.error
            ? query
              ? ` (${shown.length} of ${tools.tools.length} match)`
              : ` (${tools.tools.length})`
            : ""}
        </h4>
        {tools.isLoading ? (
          <Skeleton className="h-16 w-full" />
        ) : tools.error ? (
          <p className="text-sm text-natural-200">
            Could not reach this toolkit, so its tools are unknown.
            <span className="mt-1 block text-xs break-words text-natural-300">{tools.error}</span>
          </p>
        ) : shown.length === 0 ? (
          <p className="text-sm text-natural-200">
            {query ? "No tools match your search." : "No tools available."}
          </p>
        ) : (
          shown.map((tool, i) => (
            <div
              key={`${tool.name}-${i}`}
              className="flex flex-col gap-2 rounded-lg border border-primary-400/60 bg-primary-700/40 p-4"
            >
              <code className="text-sm font-medium text-natural-50">
                <Highlight text={toolName(tool)} query={query} />
              </code>
              <ExpandablePlainText text={toolDescription(tool)} />
            </div>
          ))
        )}
      </section>
    </div>
  );
};
