import { useEffect, useState, type KeyboardEvent, type ReactNode } from "react";
import { useQueries } from "@tanstack/react-query";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faArrowLeft,
  faChevronRight,
  faMagnifyingGlass,
  faWandMagicSparkles,
  faBook,
  faUserGear,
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
import { useSkillSelection } from "@/hooks/useSkillSelection";
import { useGetSkills, type SkillPublic } from "@/services/useGetSkills";
import { useGetSubagents, type SubagentPublic } from "@/services/useGetSubagents";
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
type KindFilter = "all" | "toolkits" | "skills" | "subagents";
type Detail = { kind: "toolkit" | "skill" | "subagent"; name: string };

const KINDS: { key: KindFilter; label: string }[] = [
  { key: "all", label: "Everything" },
  { key: "toolkits", label: "Toolkits" },
  { key: "skills", label: "Skills" },
  { key: "subagents", label: "Subagents" },
];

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

const skillMatches = (skill: SkillPublic, q: string) =>
  matches(skill.name, q) ||
  matches(skill.description, q) ||
  skill.requires_mcp_servers.some((name) => matches(name, q)) ||
  skill.files.some((file) => matches(file.path, q));

const subagentMatches = (subagent: SubagentPublic, q: string) =>
  matches(subagent.name, q) || matches(subagent.description, q);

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
 * Every toolkit, skill and subagent as a card, in a near full screen dialog. The
 * side panel gets cramped past a handful of toolkits; this view has room for a
 * grid, a keyword search across all of them (tools included), a type filter, and
 * a detail page per card. The switches edit the same choices as the side panel
 * (useMcpServerSelection, useSkillSelection). Subagents have no switch: they are
 * part of the agent graph and the agent decides when to delegate.
 */
export const ToolkitsBrowser = ({ open, onOpenChange }: ToolkitsBrowserProps) => {
  const { data, isLoading, isError, hasNextPage, isFetchingNextPage, fetchNextPage } =
    useGetMcpServers();
  const { isSelected, toggle, setMany } = useMcpServerSelection();
  // Auto: the agent gets every usable toolkit, so the switches, filters and bulk
  // buttons are greyed out. The user's own choice is kept for when auto goes off.
  const { auto, setAuto } = useMcpAutoMode();
  const skillSelection = useSkillSelection();
  // Only while open: the Toolkits menu keeps a closed browser mounted on every page.
  const skillsQuery = useGetSkills({ enabled: open });
  const {
    hasNextPage: hasMoreSkills,
    isFetchingNextPage: fetchingMoreSkills,
    fetchNextPage: fetchMoreSkills,
  } = skillsQuery;
  const subagentsQuery = useGetSubagents({ enabled: open });
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [kind, setKind] = useState<KindFilter>("all");
  const [detail, setDetail] = useState<Detail | null>(null);

  // The browser searches the whole catalog, so it loads every page, not only
  // the ones the side panel scrolled to.
  useEffect(() => {
    if (open && hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [open, hasNextPage, isFetchingNextPage, fetchNextPage]);
  useEffect(() => {
    if (open && hasMoreSkills && !fetchingMoreSkills) void fetchMoreSkills();
  }, [open, hasMoreSkills, fetchingMoreSkills, fetchMoreSkills]);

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
  const showToolkits = kind === "all" || kind === "toolkits";
  const showSkills = kind === "all" || kind === "skills";
  const showSubagents =
    kind === "subagents" || (kind === "all" && shownStatus === "all");

  // Disabled skills cannot be requested, so the browser leaves them out, as it does disabled toolkits.
  const skills = (skillsQuery.data?.pages.flatMap((page) => page.data) ?? []).filter(
    (skill) => skill.enabled
  );
  const subagents = subagentsQuery.data ?? [];
  const isSkillOn = (skill: SkillPublic) => skillSelection.isSelected(skill.name);
  const filteredSkills = !showSkills
    ? []
    : skills.filter((skill) => {
        if (shownStatus === "on" && !isSkillOn(skill)) return false;
        if (shownStatus === "off" && isSkillOn(skill)) return false;
        return !q || skillMatches(skill, q);
      });
  const filteredSubagents = !showSubagents
    ? []
    : subagents.filter((subagent) => !q || subagentMatches(subagent, q));

  const filteredToolkits = servers.filter((server) => {
    if (!showToolkits) return false;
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
  const toolkitsOn = servers.filter(isOn).length;
  const skillsOn = skills.filter(isSkillOn).length;
  const usableCount =
    servers.filter((s) => !isBlockedByCredentials(s)).length + skills.length;
  // The On and Off chips count what the type filter keeps, before the search.
  const scopeTotal = (showToolkits ? servers.length : 0) + (showSkills ? skills.length : 0);
  const scopeOn = (showToolkits ? toolkitsOn : 0) + (showSkills ? skillsOn : 0);
  const allInScope =
    scopeTotal + ((kind === "all" || kind === "subagents") ? subagents.length : 0);
  const shownCount = filteredToolkits.length + filteredSkills.length + filteredSubagents.length;

  // Enable all / Disable all act on the toolkits and skills shown, so a search or a
  // type narrows them. A toolkit blocked by missing credentials cannot be switched
  // on from here, as with its own switch.
  const switchable = filteredToolkits.filter((s) => !isBlockedByCredentials(s));
  const canEnable =
    !auto && (switchable.some((s) => !isOn(s)) || filteredSkills.some((s) => !isSkillOn(s)));
  const canDisable = !auto && (filteredToolkits.some(isOn) || filteredSkills.some(isSkillOn));
  const switchableShown = filteredToolkits.length + filteredSkills.length;
  const narrowed = switchableShown !== servers.length + skills.length;
  // The count is what the button switches: Enable skips toolkits blocked by credentials.
  const bulkLabel = (verb: string, count: number) =>
    narrowed ? `${verb} ${count} shown` : `${verb} all`;
  const setAllShown = (on: boolean) => {
    const toolkitNames = (on ? switchable : filteredToolkits).map((s) => s.name);
    if (toolkitNames.length) setMany(toolkitNames, on);
    const skillNames = filteredSkills.map((s) => s.name);
    if (skillNames.length) skillSelection.setMany(skillNames, on);
  };

  const detailToolkit =
    detail?.kind === "toolkit" ? (servers.find((s) => s.name === detail.name) ?? null) : null;
  const detailSkill =
    detail?.kind === "skill" ? (skills.find((s) => s.name === detail.name) ?? null) : null;
  const detailSubagent =
    detail?.kind === "subagent"
      ? (subagents.find((s) => s.name === detail.name) ?? null)
      : null;

  const kindCount = (k: KindFilter) =>
    k === "toolkits"
      ? servers.length
      : k === "skills"
        ? skills.length
        : k === "subagents"
          ? subagents.length
          : servers.length + skills.length + subagents.length;

  const handleOpenChange = (next: boolean) => {
    if (!next) setDetail(null);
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
            Toolkits, skills and subagents
          </DialogTitle>
          <DialogDescription className="mt-2 max-w-3xl text-sm text-natural-200 font-['NotesESA'] leading-6">
            Toolkits (MCP servers) give the assistant tools to call, skills give it
            step-by-step know-how for a task, and subagents take on parts of the
            work. Switch toolkits and skills on to include them when you send a
            prompt, or open any card to read more.
          </DialogDescription>

          <div className="mt-5 grid grid-cols-3 overflow-hidden rounded-lg border border-primary-400/60 md:max-w-3xl md:grid-cols-5">
            <Stat value={servers.length} label="Toolkits" />
            <Stat value={totalTools} label="Tools" />
            <Stat value={skills.length} label="Skills" />
            <Stat value={subagents.length} label="Subagents" />
            <Stat
              value={auto ? usableCount : toolkitsOn + skillsOn}
              label={auto ? "For the agent" : "Switched on"}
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
                placeholder="Search toolkits, tools, skills and subagents…"
                aria-label="Search toolkits, tools, skills and subagents"
                className="h-12 w-full rounded-lg border border-control bg-primary-700 pr-4 pl-11 text-base text-natural-50 outline-none placeholder:text-natural-200/70 focus:border-focus"
              />
            </label>
            <div className="flex gap-2" role="tablist" aria-label="Filter">
              {(["all", "on", "off"] as const).map((s) => (
                <Chip
                  key={s}
                  disabled={auto || kind === "subagents"}
                  active={shownStatus === s}
                  onClick={() => setStatus(s)}
                  count={
                    s === "all" ? scopeTotal : s === "on" ? scopeOn : scopeTotal - scopeOn
                  }
                >
                  {s === "all" ? "All" : s === "on" ? "On" : "Off"}
                </Chip>
              ))}
            </div>
            <Tooltip
              content="EVE picks the toolkits and skills for each message."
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
          <div className="mt-3 flex flex-wrap gap-2" role="tablist" aria-label="Type">
            {KINDS.map(({ key, label }) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={kind === key}
                data-testid={`toolkits-browser-kind-${key}`}
                onClick={() => {
                  setKind(key);
                  setDetail(null);
                }}
                className={cn(
                  "flex h-9 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm transition-colors",
                  kind === key
                    ? "border-natural-100 bg-primary-700 text-natural-50"
                    : "border-primary-400/60 text-natural-200 hover:bg-primary-700"
                )}
              >
                {label}
                <span className="text-xs text-natural-200">{kindCount(key)}</span>
              </button>
            ))}
          </div>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-6 md:px-10">
          {detailToolkit ? (
            <ToolkitDetail
              server={detailToolkit}
              tools={toolsByName.get(detailToolkit.name)!}
              query={q}
              on={isOn(detailToolkit)}
              auto={auto}
              onToggle={() => toggle(detailToolkit.name)}
              onBack={() => setDetail(null)}
            />
          ) : detailSkill ? (
            <SkillDetail
              skill={detailSkill}
              query={q}
              on={isSkillOn(detailSkill)}
              auto={auto}
              onToggle={() => skillSelection.toggle(detailSkill.name)}
              onBack={() => setDetail(null)}
            />
          ) : detailSubagent ? (
            <SubagentDetail subagent={detailSubagent} onBack={() => setDetail(null)} />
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
                  every toolkit and skill below and picks what it needs for each message. Turn
                  Auto off to choose yourself; your choice is kept.
                </p>
              )}
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-natural-200">
                  Showing {shownCount} of {allInScope}
                  {q ? ` matching “${query.trim()}”` : ""}
                </p>
                <div className="flex gap-2">
                  <BulkButton
                    testId="toolkits-browser-enable-all"
                    disabled={!canEnable}
                    onClick={() => setAllShown(true)}
                  >
                    {bulkLabel("Enable", switchable.length + filteredSkills.length)}
                  </BulkButton>
                  <BulkButton
                    testId="toolkits-browser-disable-all"
                    disabled={!canDisable}
                    onClick={() => setAllShown(false)}
                  >
                    {bulkLabel("Disable", switchableShown)}
                  </BulkButton>
                </div>
              </div>
              {shownCount === 0 ? (
                <p className="py-16 text-center text-natural-200">
                  {q ? "Nothing matches your search." : "Nothing to show here yet."}
                </p>
              ) : (
                <div className="flex flex-col gap-8">
                  {filteredToolkits.length > 0 && (
                    <Section title="Toolkits" count={filteredToolkits.length} show={kind === "all"}>
                      {filteredToolkits.map((server) => (
                        <ToolkitCard
                          key={server.id ?? server.name}
                          server={server}
                          tools={toolsByName.get(server.name)!}
                          query={q}
                          on={isOn(server)}
                          auto={auto}
                          onToggle={() => toggle(server.name)}
                          onOpen={() => setDetail({ kind: "toolkit", name: server.name })}
                        />
                      ))}
                    </Section>
                  )}
                  {filteredSkills.length > 0 && (
                    <Section
                      title="Skills"
                      count={filteredSkills.length}
                      show={kind === "all"}
                      note="A skill change applies from your next message."
                    >
                      {filteredSkills.map((skill) => (
                        <SkillCard
                          key={skill.id ?? skill.name}
                          skill={skill}
                          query={q}
                          on={isSkillOn(skill)}
                          auto={auto}
                          onToggle={() => skillSelection.toggle(skill.name)}
                          onOpen={() => setDetail({ kind: "skill", name: skill.name })}
                        />
                      ))}
                    </Section>
                  )}
                  {filteredSubagents.length > 0 && (
                    <Section
                      title="Subagents"
                      count={filteredSubagents.length}
                      show={kind === "all"}
                      note="Always available: the assistant decides when to hand work to one."
                    >
                      {filteredSubagents.map((subagent) => (
                        <SubagentCard
                          key={subagent.name}
                          subagent={subagent}
                          query={q}
                          onOpen={() => setDetail({ kind: "subagent", name: subagent.name })}
                        />
                      ))}
                    </Section>
                  )}
                </div>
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
      <BackButton onBack={onBack} />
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

const Section = ({
  title,
  count,
  show,
  note,
  children,
}: {
  title: string;
  count: number;
  /** The heading shows only when several types are listed. */
  show: boolean;
  note?: string;
  children: ReactNode;
}) => (
  <section className="flex flex-col gap-3">
    {(show || note) && (
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        {show && (
          <h3 className="text-sm uppercase tracking-wider text-natural-100">
            {title} <span className="text-natural-200">{count}</span>
          </h3>
        )}
        {note && <p className="text-xs text-natural-200">{note}</p>}
      </div>
    )}
    <Grid>{children}</Grid>
  </section>
);

const KindBadge = ({ icon, label }: { icon: typeof faBook; label: string }) => (
  <span className="flex w-fit items-center gap-1.5 rounded-full border border-primary-400 px-2.5 py-0.5 text-[11px] uppercase tracking-wider text-natural-200">
    <FontAwesomeIcon icon={icon} className="h-2.5 w-2.5" />
    {label}
  </span>
);

type SkillViewProps = {
  skill: SkillPublic;
  query: string;
  on: boolean;
  auto: boolean;
  onToggle: () => void;
};

const SkillSwitch = ({ skill, on, auto, onToggle }: Omit<SkillViewProps, "query">) => (
  <span className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
    <span className="text-xs text-natural-200">{auto ? "Auto" : on ? "On" : "Off"}</span>
    <Switch
      data-testid={`toolkits-browser-skill-switch-${skill.name}`}
      aria-label={`Use the ${skill.name} skill`}
      checked={auto || on}
      disabled={auto}
      aria-disabled={auto}
      onCheckedChange={onToggle}
    />
  </span>
);

const clickableCard = (onOpen: () => void) => ({
  role: "button" as const,
  tabIndex: 0,
  onClick: onOpen,
  onKeyDown: (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      onOpen();
    }
  },
});

const cardClass =
  "group flex min-w-0 cursor-pointer flex-col gap-3 rounded-lg border bg-primary-700/40 p-5 text-left transition-colors outline-none hover:border-natural-200 focus-visible:ring-2 focus-visible:ring-focus";

const SkillCard = ({
  skill,
  query,
  on,
  auto,
  onToggle,
  onOpen,
}: SkillViewProps & { onOpen: () => void }) => (
  <div
    {...clickableCard(onOpen)}
    data-testid="toolkits-browser-skill-card"
    className={cn(
      cardClass,
      auto
        ? "border-primary-400/60 opacity-50 grayscale hover:opacity-80"
        : on
          ? "border-success-200/60"
          : "border-primary-400/60"
    )}
  >
    <div className="flex min-w-0 items-start justify-between gap-3">
      <h3 className="min-w-0 break-words text-lg font-semibold leading-tight text-natural-50">
        <Highlight text={skill.name} query={query} />
      </h3>
      <SkillSwitch skill={skill} on={on} auto={auto} onToggle={onToggle} />
    </div>
    <KindBadge icon={faBook} label="Skill" />
    {skill.description && (
      <p className="line-clamp-3 text-sm leading-6 text-natural-200">
        <Highlight text={skill.description} query={query} />
      </p>
    )}
    <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-1">
      {skill.requires_mcp_servers.length > 0 && (
        <span className="text-xs text-natural-200">Uses</span>
      )}
      {skill.requires_mcp_servers.map((name) => (
        <code
          key={name}
          className={cn(
            "rounded bg-primary-800/70 px-2 py-1 text-xs text-natural-100",
            query && matches(name, query) && "ring-1 ring-success-200/70"
          )}
        >
          <Highlight text={name} query={query} />
        </code>
      ))}
    </div>
    <div className="flex items-center justify-between border-t border-primary-400/40 pt-3 text-xs text-natural-200">
      <span>
        {skill.files.length} file{skill.files.length === 1 ? "" : "s"}
      </span>
      <span className="flex items-center gap-1 group-hover:text-natural-50">
        Details <FontAwesomeIcon icon={faChevronRight} className="h-3 w-3" />
      </span>
    </div>
  </div>
);

const SubagentCard = ({
  subagent,
  query,
  onOpen,
}: {
  subagent: SubagentPublic;
  query: string;
  onOpen: () => void;
}) => (
  <div
    {...clickableCard(onOpen)}
    data-testid="toolkits-browser-subagent-card"
    className={cn(cardClass, "border-primary-400/60")}
  >
    <div className="flex min-w-0 items-start justify-between gap-3">
      <h3 className="min-w-0 break-words text-lg font-semibold leading-tight text-natural-50">
        <Highlight text={subagent.name} query={query} />
      </h3>
      <span className="text-xs text-natural-200">Always on</span>
    </div>
    <KindBadge icon={faUserGear} label="Subagent" />
    <p className="line-clamp-4 text-sm leading-6 text-natural-200">
      <Highlight text={subagent.description} query={query} />
    </p>
    <div className="mt-auto flex items-center justify-between border-t border-primary-400/40 pt-3 text-xs text-natural-200">
      <span>The assistant delegates to it</span>
      <span className="flex items-center gap-1 group-hover:text-natural-50">
        Details <FontAwesomeIcon icon={faChevronRight} className="h-3 w-3" />
      </span>
    </div>
  </div>
);

const BackButton = ({ onBack }: { onBack: () => void }) => (
  <button
    type="button"
    onClick={onBack}
    className="flex w-fit cursor-pointer items-center gap-2 text-sm text-natural-200 hover:text-natural-50"
  >
    <FontAwesomeIcon icon={faArrowLeft} className="h-3 w-3" />
    Back to all
  </button>
);

const SkillDetail = ({
  skill,
  query,
  on,
  auto,
  onToggle,
  onBack,
}: SkillViewProps & { onBack: () => void }) => (
  <div className="mx-auto flex max-w-4xl flex-col gap-6">
    <BackButton onBack={onBack} />
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="flex min-w-0 flex-col gap-2">
        <h3 className="break-words text-2xl font-semibold text-natural-50">{skill.name}</h3>
        <KindBadge icon={faBook} label="Skill" />
      </div>
      <SkillSwitch skill={skill} on={on} auto={auto} onToggle={onToggle} />
    </div>
    {skill.description && (
      <p className="text-sm leading-6 text-natural-200">
        <Highlight text={skill.description} query={query} />
      </p>
    )}
    <p className="text-xs text-natural-200">
      A skill change applies from your next message.
    </p>
    <section className="flex flex-col gap-3">
      <h4 className="text-sm uppercase tracking-wider text-natural-200">Uses these toolkits</h4>
      {skill.requires_mcp_servers.length === 0 ? (
        <p className="text-sm text-natural-200">No toolkit needed.</p>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {skill.requires_mcp_servers.map((name) => (
            <code key={name} className="rounded bg-primary-800/70 px-2 py-1 text-xs text-natural-100">
              {name}
            </code>
          ))}
        </div>
      )}
    </section>
    <section className="flex flex-col gap-3">
      <h4 className="text-sm uppercase tracking-wider text-natural-200">
        Files ({skill.files.length})
      </h4>
      {skill.files.map((file) => (
        <div
          key={file.path}
          className="flex items-center justify-between rounded-lg border border-primary-400/60 bg-primary-700/40 px-4 py-2"
        >
          <code className="text-sm text-natural-50">
            <Highlight text={file.path} query={query} />
          </code>
          <span className="text-xs text-natural-200">{file.size} bytes</span>
        </div>
      ))}
    </section>
  </div>
);

const SubagentDetail = ({
  subagent,
  onBack,
}: {
  subagent: SubagentPublic;
  onBack: () => void;
}) => (
  <div className="mx-auto flex max-w-4xl flex-col gap-6">
    <BackButton onBack={onBack} />
    <div className="flex flex-col gap-2">
      <h3 className="break-words text-2xl font-semibold text-natural-50">{subagent.name}</h3>
      <KindBadge icon={faUserGear} label="Subagent" />
    </div>
    <ExpandablePlainText text={subagent.description} />
    <p className="text-xs text-natural-200">
      Always available: the assistant decides when to hand a part of the work to this
      subagent. It has no switch.
    </p>
  </div>
);
