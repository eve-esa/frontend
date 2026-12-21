import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { usagePeriodLabel } from "@/utilities/apiKeys";
import { ApiKeyUsageRow } from "./ApiKeyUsageRow";
import type { ApiKeyUsage } from "@/types";

const render = (usage?: ApiKeyUsage) =>
  renderToStaticMarkup(
    <table>
      <tbody>
        <ApiKeyUsageRow keyName="Local script" usage={usage} />
      </tbody>
    </table>,
  );

describe("ApiKeyUsageRow", () => {
  it("shows the total and one line per kind of call, in a fixed order", () => {
    const html = render({
      id: "key-1",
      requests: 1241,
      tokens: 85300,
      by_kind: {
        retrieve: { requests: 1240, tokens: 85299 },
        models: { requests: 1, tokens: 1 },
      },
    });
    expect(html).toContain(">1,241 requests, 85,300 tokens</summary>");
    expect(html).toContain("1 request, 1 token<");
    expect(html).toContain("1,240 requests, 85,299 tokens");
    expect(html.indexOf("Models (/v1)")).toBeLessThan(html.indexOf("Document search"));
    expect(html).not.toContain("Toolkits");
  });

  it("says so when the key made no call", () => {
    expect(render()).toContain("No usage in this period");
  });
});

describe("usagePeriodLabel", () => {
  it("names the budget period, in UTC", () => {
    expect(
      usagePeriodLabel({
        period_start: "2026-12-01T23:30:00Z",
        period_end: "2027-01-01T23:30:00Z",
        keys: [],
      }),
    ).toBe("Usage since 1 Dec 2026, resets 1 Jan 2027");
  });

  it("falls back to 30 days without a budget period", () => {
    expect(
      usagePeriodLabel({ period_start: "2026-12-01T00:00:00Z", period_end: null, keys: [] }),
    ).toBe("Usage in the last 30 days");
  });
});
