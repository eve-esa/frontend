import type { ReactNode } from "react";
import dayjs from "dayjs";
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
  customRangeProblem,
  formatCount,
  saveFile,
  sumUsage,
  USAGE_RANGES,
  usagePeriodLabel,
  usageSummaryCsv,
} from "@/utilities/apiKeys";
import type {
  ApiKey,
  ApiKeysUsageResponse,
  ApiKeyUsageFilters,
  ApiKeyUsageRange,
} from "@/types";

// Radix Select gives no item an empty value: "all" stands for no filter.
const ALL = "all";

type ApiKeysUsagePanelProps = {
  /** The keys that can still be picked; usage of deleted keys stays in "All keys". */
  keys: ApiKey[];
  usage: ApiKeysUsageResponse | undefined;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  filters: ApiKeyUsageFilters;
  onFiltersChange: (filters: ApiKeyUsageFilters) => void;
};

const BOX = "rounded-md border border-primary-400/40 p-3";

const Fact = ({ label, value, testId }: { label: string; value: string; testId: string }) => (
  <div className={BOX}>
    <dt className="text-sm text-natural-200">{label}</dt>
    <dd data-testid={testId} className="m-0 mt-1 text-lg font-bold tabular-nums text-natural-50">
      {value}
    </dd>
  </div>
);

// Every table: the first column takes the room left, the numbers have one fixed width.
const TH = "pb-2 pr-3 font-medium";
const TH_NUM = "w-20 pb-2 text-right font-medium sm:w-28";
const TD = "py-2 pr-3 text-natural-100";
const TD_NUM = "py-2 text-right tabular-nums text-natural-100";

/** A titled table; a long one scrolls inside its own box. */
const UsageTable = ({
  title,
  testId,
  head,
  children,
  empty,
  tall,
  note,
  className,
}: {
  title: string;
  testId: string;
  head: ReactNode;
  children: ReactNode;
  empty?: string;
  tall?: boolean;
  note?: string;
  className?: string;
}) => (
  <section className={`flex min-w-0 flex-col gap-2 ${BOX} ${className ?? ""}`}>
    <div>
      <h4 className="text-sm font-semibold text-natural-50">{title}</h4>
      {note && <p className="mt-0.5 text-xs text-primary-300">{note}</p>}
    </div>
    {empty ? (
      <p data-testid={`${testId}-empty`} className="text-sm text-primary-300">
        {empty}
      </p>
    ) : (
      <div className={`overflow-x-auto ${tall ? "max-h-72 overflow-y-auto" : ""}`}>
        <table data-testid={testId} className="w-full table-fixed text-left text-sm">
          <thead>
            <tr className="text-primary-300">{head}</tr>
          </thead>
          <tbody>{children}</tbody>
        </table>
      </div>
    )}
  </section>
);

const FilterSelect = ({
  label,
  testId,
  value,
  onChange,
  options,
}: {
  label: string;
  testId: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
}) => (
  <Select value={value} onValueChange={onChange}>
    <SelectTrigger
      size="sm"
      aria-label={label}
      data-testid={testId}
      className="w-full bg-natural-900 sm:w-52"
    >
      <SelectValue />
    </SelectTrigger>
    <SelectContent>
      {options.map((option) => (
        <SelectItem key={option.value} value={option.value} data-testid={`${testId}-option`}>
          {option.label}
        </SelectItem>
      ))}
    </SelectContent>
  </Select>
);

const DATE_INPUT =
  "h-8 rounded-md border border-control bg-natural-900 px-2 text-sm text-natural-100 [color-scheme:dark] in-data-[theme=light]:[color-scheme:light]";

/**
 * Usage of the user's keys, like a provider's usage page: a range, a key and a
 * model to pick, the totals, then the same totals per type, per model and per day.
 */
export const ApiKeysUsagePanel = ({
  keys,
  usage,
  isLoading,
  isError,
  onRetry,
  filters,
  onFiltersChange,
}: ApiKeysUsagePanelProps) => {
  const set = (change: Partial<ApiKeyUsageFilters>) => onFiltersChange({ ...filters, ...change });
  const rangeProblem =
    filters.range === "custom" ? customRangeProblem(filters.from, filters.to) : null;
  // The filters narrow the request: every key the answer holds is in the selection.
  const totals = sumUsage(usage?.keys ?? []);
  const models = usage?.models ?? [];
  const pickedModel = filters.model && models.includes(filters.model) ? filters.model : undefined;

  return (
    <div data-testid="api-keys-usage" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-md font-semibold text-natural-50">Usage</h3>
        {usage && !isLoading && !isError && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="api-keys-usage-export"
            onClick={() =>
              saveFile(
                new Blob([usageSummaryCsv(usage, totals)], { type: "text/csv;charset=utf-8" }),
                "api-key-usage-summary.csv",
              )
            }
          >
            Download CSV
          </Button>
        )}
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <FilterSelect
          label="Usage range"
          testId="api-keys-usage-range"
          value={filters.range}
          onChange={(value) => set({ range: value as ApiKeyUsageRange })}
          options={USAGE_RANGES}
        />
        <FilterSelect
          label="API key"
          testId="api-keys-usage-key"
          value={filters.keyId && keys.some((key) => key.id === filters.keyId) ? filters.keyId : ALL}
          onChange={(value) => set({ keyId: value === ALL ? undefined : value })}
          options={[
            { value: ALL, label: "All keys" },
            ...keys.map((key) => ({ value: key.id, label: key.name })),
          ]}
        />
        <FilterSelect
          label="Model"
          testId="api-keys-usage-model"
          value={pickedModel ?? ALL}
          onChange={(value) => set({ model: value === ALL ? undefined : value })}
          options={[
            { value: ALL, label: "All models" },
            ...models.map((model) => ({ value: model, label: model })),
          ]}
        />
      </div>

      {filters.range === "custom" && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-natural-200">
          <label className="flex items-center gap-2">
            From
            <input
              type="date"
              data-testid="api-keys-usage-from"
              className={DATE_INPUT}
              value={filters.from ?? ""}
              onChange={(event) => set({ from: event.target.value || undefined })}
            />
          </label>
          <label className="flex items-center gap-2">
            To
            <input
              type="date"
              data-testid="api-keys-usage-to"
              className={DATE_INPUT}
              value={filters.to ?? ""}
              onChange={(event) => set({ to: event.target.value || undefined })}
            />
          </label>
          {rangeProblem && (
            <span data-testid="api-keys-usage-range-problem" className="text-danger-100">
              {rangeProblem}
            </span>
          )}
        </div>
      )}

      {!rangeProblem && isLoading && <Skeleton className="h-32 w-full" />}

      {!rangeProblem && isError && !isLoading && (
        <div className="flex items-center gap-3">
          <p data-testid="api-keys-usage-error" className="text-sm text-danger-100">
            Could not load the usage of your keys.
          </p>
          <Button type="button" variant="outline" size="sm" onClick={onRetry}>
            Retry
          </Button>
        </div>
      )}

      {!rangeProblem && usage && !isLoading && !isError && (
        <>
          <p data-testid="api-keys-usage-period" className="text-sm text-primary-300">
            {usagePeriodLabel(usage)}
          </p>
          <dl className="m-0 grid grid-cols-2 gap-3 md:grid-cols-4">
            <Fact label="Requests" value={formatCount(totals.requests)} testId="api-keys-usage-requests" />
            <Fact label="Tokens" value={formatCount(totals.tokens)} testId="api-keys-usage-tokens" />
            <Fact
              label="Model calls"
              value={formatCount((usage.by_model ?? []).reduce((sum, row) => sum + row.calls, 0))}
              testId="api-keys-usage-model-calls"
            />
            <Fact
              label="Keys used"
              value={formatCount(usage.keys.filter((key) => key.requests > 0).length)}
              testId="api-keys-usage-keys-used"
            />
          </dl>

          <div className="grid gap-3 xl:grid-cols-2">
            <UsageTable
              title="By type"
              testId="api-keys-usage-by-kind"
              head={
                <>
                  <th scope="col" className={TH}>Type</th>
                  <th scope="col" className={TH_NUM}>Requests</th>
                  <th scope="col" className={TH_NUM}>Tokens</th>
                </>
              }
            >
              {totals.byKind.map(({ kind, label, requests, tokens }) => (
                <tr
                  key={kind}
                  data-testid="api-keys-usage-kind"
                  data-kind={kind}
                  // An unused type stays listed, dimmed.
                  className={`border-t border-primary-400/30 ${requests ? "" : "opacity-50"}`}
                >
                  <td className={TD}>{label}</td>
                  <td className={TD_NUM}>{formatCount(requests)}</td>
                  <td className={TD_NUM}>{formatCount(tokens)}</td>
                </tr>
              ))}
            </UsageTable>

            <UsageTable
              title="By day"
              testId="api-keys-usage-by-day"
              tall
              empty={usage.by_day?.length ? undefined : "No requests in this range."}
              head={
                <>
                  <th scope="col" className={TH}>Day</th>
                  <th scope="col" className={TH_NUM}>Requests</th>
                  <th scope="col" className={TH_NUM}>Tokens</th>
                </>
              }
            >
              {[...(usage.by_day ?? [])].reverse().map((day) => (
                <tr
                  key={day.date}
                  data-testid="api-keys-usage-day"
                  data-date={day.date}
                  className="border-t border-primary-400/30"
                >
                  <td className={TD}>{dayjs(day.date).format("ddd, D MMM YYYY")}</td>
                  <td className={TD_NUM}>{formatCount(day.requests)}</td>
                  <td className={TD_NUM}>{formatCount(day.tokens)}</td>
                </tr>
              ))}
            </UsageTable>

            <UsageTable
              title="By model"
              testId="api-keys-usage-by-model"
              className="xl:col-span-2"
              note="Input and output tokens as counted by the provider for each model call. One chat can call a model several times, so these differ from the tokens charged to your budget."
              empty={usage.by_model?.length ? undefined : "No model calls in this range."}
              head={
                <>
                  <th scope="col" className={TH}>Model</th>
                  <th scope="col" className={TH_NUM}>Calls</th>
                  <th scope="col" className={TH_NUM}>Input</th>
                  <th scope="col" className={TH_NUM}>Output</th>
                </>
              }
            >
              {(usage.by_model ?? []).map((row) => (
                <tr
                  key={row.model}
                  data-testid="api-keys-usage-model-row"
                  className="border-t border-primary-400/30"
                >
                  <td className={`${TD} truncate`} title={row.model}>
                    {row.model}
                  </td>
                  <td className={TD_NUM}>{formatCount(row.calls)}</td>
                  <td className={TD_NUM}>{formatCount(row.input_tokens)}</td>
                  <td className={TD_NUM}>{formatCount(row.output_tokens)}</td>
                </tr>
              ))}
            </UsageTable>
          </div>
        </>
      )}
    </div>
  );
};
