import { useState } from "react";
import dayjs from "dayjs";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/Skeleton";
import {
  downloadUsageLogCsv,
  useApiKeysUsageLog,
  type UsageLogFilters,
} from "@/services/useApiKeys";
import {
  customRangeProblem,
  formatCount,
  formatDuration,
  kindLabel,
  USAGE_KINDS,
} from "@/utilities/apiKeys";
import type {
  ApiKey,
  ApiKeyUsageFilters,
  ApiKeyUsageKind,
  ApiKeyUsageLogItem,
  ApiKeyUsageOutcome,
} from "@/types";

const ALL = "all";

const RESULTS: { value: string; label: string }[] = [
  { value: ALL, label: "All results" },
  { value: "success", label: "Successful" },
  { value: "error", label: "Failed" },
];

const TH = "pb-2 pr-3 font-medium whitespace-nowrap";
const TD = "py-2 pr-3 align-top";

const Result = ({ item }: { item: ApiKeyUsageLogItem }) => {
  if (item.outcome === "success") {
    return <span className="text-success-200">{item.status_code ?? "OK"}</span>;
  }
  if (item.outcome === "error") {
    return <span className="text-danger-100">{item.status_code ?? "Failed"}</span>;
  }
  return <span className="text-primary-300">–</span>;
};

type ApiKeysUsageLogProps = {
  /** Names for the key column; a deleted key shows as such. */
  keys: ApiKey[];
  /** Range, key and model, shared with the usage panel. */
  filters: ApiKeyUsageFilters;
};

/** The calls made with the user's keys, newest first, 50 at a time, with a CSV download. */
export const ApiKeysUsageLog = ({ keys, filters }: ApiKeysUsageLogProps) => {
  const [log, setLog] = useState<UsageLogFilters>({});
  const [downloading, setDownloading] = useState(false);
  const query = useApiKeysUsageLog(filters, log);
  const rangeProblem =
    filters.range === "custom" ? customRangeProblem(filters.from, filters.to) : null;
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];
  const keyName = (id: string | null) =>
    keys.find((key) => key.id === id)?.name ?? (id ? "Deleted key" : "–");

  const download = async () => {
    setDownloading(true);
    try {
      const truncated = await downloadUsageLogCsv(filters, log);
      if (truncated) toast.info("The file holds the newest 10,000 calls. Narrow the range for the rest.");
    } catch {
      toast.error("Could not download the log. Try again.");
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div data-testid="api-keys-usage-log" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-md font-semibold text-natural-50">Requests</h3>
        <Button
          type="button"
          variant="outline"
          size="sm"
          data-testid="api-keys-usage-log-export"
          onClick={() => void download()}
          disabled={downloading || rangeProblem !== null || items.length === 0}
        >
          {downloading ? "Downloading…" : "Download CSV"}
        </Button>
      </div>
      <p className="text-sm text-primary-300">
        Each call made with your keys, newest first. The range, key and model above apply here too.
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <Select
          value={log.kind ?? ALL}
          onValueChange={(value) =>
            setLog({ ...log, kind: value === ALL ? undefined : (value as ApiKeyUsageKind) })
          }
        >
          <SelectTrigger
            size="sm"
            aria-label="Type"
            data-testid="api-keys-usage-log-kind"
            className="w-44 bg-natural-900"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL} data-testid="api-keys-usage-log-kind-option">
              All types
            </SelectItem>
            {USAGE_KINDS.map(({ kind, label }) => (
              <SelectItem key={kind} value={kind} data-testid="api-keys-usage-log-kind-option">
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={log.outcome ?? ALL}
          onValueChange={(value) =>
            setLog({ ...log, outcome: value === ALL ? undefined : (value as ApiKeyUsageOutcome) })
          }
        >
          <SelectTrigger
            size="sm"
            aria-label="Result"
            data-testid="api-keys-usage-log-outcome"
            className="w-44 bg-natural-900"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {RESULTS.map(({ value, label }) => (
              <SelectItem key={value} value={value} data-testid="api-keys-usage-log-outcome-option">
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {rangeProblem ? null : query.isLoading ? (
        <Skeleton className="h-24 w-full" />
      ) : query.isError ? (
        <div className="flex items-center gap-3">
          <p data-testid="api-keys-usage-log-error" className="text-sm text-danger-100">
            Could not load the requests.
          </p>
          <Button type="button" variant="outline" size="sm" onClick={() => void query.refetch()}>
            Retry
          </Button>
        </div>
      ) : items.length === 0 ? (
        <p data-testid="api-keys-usage-log-empty" className="text-sm text-primary-300">
          No requests match these filters.
        </p>
      ) : (
        <>
          <div className="overflow-x-auto">
            {/* Seven columns do not fit a phone: the table keeps its width and scrolls sideways. */}
            <table
              data-testid="api-keys-usage-log-table"
              className="w-full min-w-[46rem] text-left text-sm"
            >
              <thead>
                <tr className="text-primary-300">
                  <th scope="col" className={TH}>Time</th>
                  <th scope="col" className={TH}>Key</th>
                  <th scope="col" className={TH}>Type</th>
                  <th scope="col" className={TH}>Model or tool</th>
                  <th scope="col" className={`${TH} text-right`}>Tokens</th>
                  <th scope="col" className={TH}>Result</th>
                  <th scope="col" className={`${TH} text-right`}>Duration</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr
                    key={`${item.kind}-${item.id}`}
                    data-testid="api-keys-usage-log-row"
                    data-kind={item.kind}
                    data-outcome={item.outcome ?? ""}
                    className="border-t border-primary-400/30 text-natural-100"
                  >
                    <td
                      className={`${TD} whitespace-nowrap tabular-nums`}
                      title={dayjs(item.timestamp).format("D MMM YYYY, HH:mm:ss Z")}
                    >
                      {dayjs(item.timestamp).format("D MMM, HH:mm:ss")}
                    </td>
                    <td className={`${TD} max-w-40 truncate`} title={keyName(item.api_key_id)}>
                      {keyName(item.api_key_id)}
                    </td>
                    <td className={`${TD} whitespace-nowrap`}>{kindLabel(item.kind)}</td>
                    <td
                      className={`${TD} max-w-64 truncate text-natural-200`}
                      title={item.detail ?? undefined}
                    >
                      {item.detail ?? "–"}
                    </td>
                    <td className={`${TD} text-right tabular-nums`}>{formatCount(item.tokens)}</td>
                    <td className={TD} data-testid="api-keys-usage-log-result">
                      <Result item={item} />
                    </td>
                    <td className={`${TD} whitespace-nowrap text-right tabular-nums`}>
                      {formatDuration(item.latency_ms)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {query.hasNextPage && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="self-center"
              data-testid="api-keys-usage-log-more"
              onClick={() => void query.fetchNextPage()}
              disabled={query.isFetchingNextPage}
            >
              {query.isFetchingNextPage ? "Loading…" : "Load more"}
            </Button>
          )}
        </>
      )}
    </div>
  );
};
