import { usageBreakdown, usageLabel } from "@/utilities/apiKeys";
import type { ApiKeyUsage } from "@/types";

type ApiKeyUsageRowProps = {
  keyName: string;
  /** Undefined when the key made no call in the period. */
  usage: ApiKeyUsage | undefined;
};

/** The line under a key: its total usage, which opens to the split by kind of call. */
export const ApiKeyUsageRow = ({ keyName, usage }: ApiKeyUsageRowProps) => (
  <tr data-testid="api-key-usage">
    {/* Two columns, not five: below `sm` the table has only Name and Actions, and a
        wider span would add empty columns that squeeze the name. */}
    <td colSpan={2} className="pb-3 text-sm text-natural-200">
      {usage ? (
        <details>
          <summary
            data-testid="api-key-usage-total"
            aria-label={`Usage of ${keyName}: ${usageLabel(usage)}`}
            className="w-fit cursor-pointer tabular-nums"
          >
            {usageLabel(usage)}
          </summary>
          <dl className="mt-2 grid w-fit grid-cols-[auto_auto] gap-x-6 gap-y-1 pl-4">
            {usageBreakdown(usage).map(({ label, value }) => (
              <div key={label} data-testid="api-key-usage-kind" className="contents">
                <dt>{label}</dt>
                <dd className="m-0 tabular-nums text-natural-100">{value}</dd>
              </div>
            ))}
          </dl>
        </details>
      ) : (
        <span data-testid="api-key-usage-total">No usage in this period</span>
      )}
    </td>
  </tr>
);
