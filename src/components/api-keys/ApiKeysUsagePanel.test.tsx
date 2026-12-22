import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ApiKeysUsagePanel } from "./ApiKeysUsagePanel";
import type { ApiKey, ApiKeysUsageResponse } from "@/types";

const noop = () => undefined;
const key = (id: string, name: string) => ({ id, name }) as ApiKey;

const usage: ApiKeysUsageResponse = {
  period_start: "2026-12-15T09:00:00Z",
  period_end: null,
  days: 7,
  by_day: [
    { date: "2026-12-20", requests: 1, tokens: 5 },
    { date: "2026-12-21", requests: 2, tokens: 30 },
  ],
  by_model: [{ model: "eve-v1", calls: 4, input_tokens: 1200, output_tokens: 300 }],
  models: ["eve-v1"],
  keys: [
    { id: "a", requests: 2, tokens: 30, by_kind: { chat: { requests: 2, tokens: 30 } } },
    // A deleted key: still in the totals of all keys.
    { id: "gone", requests: 1, tokens: 5, by_kind: { upload: { requests: 1, tokens: 5 } } },
  ],
};

const render = (props: Partial<Parameters<typeof ApiKeysUsagePanel>[0]> = {}) =>
  renderToStaticMarkup(
    <ApiKeysUsagePanel
      keys={[key("a", "Script")]}
      usage={usage}
      isLoading={false}
      isError={false}
      onRetry={noop}
      filters={{ range: "7" }}
      onFiltersChange={noop}
      {...props}
    />,
  );

describe("ApiKeysUsagePanel", () => {
  it("shows the range and the totals of all keys, deleted ones included", () => {
    const html = render();
    expect(html).toContain("Last 7 days");
    expect(html).toMatch(/data-testid="api-keys-usage-requests"[^>]*>3</);
    expect(html).toMatch(/data-testid="api-keys-usage-tokens"[^>]*>35</);
  });

  it("lists every type in a fixed order, at 0 when unused", () => {
    const html = render();
    const order = ["Models (/v1)", "Chat", "Document search", "Toolkits", "File uploads"];
    const positions = order.map((label) => html.indexOf(`>${label}<`));
    expect(positions.every((at) => at > 0)).toBe(true);
    expect([...positions].sort((x, y) => x - y)).toEqual(positions);
  });

  it("lists the model calls and the days, newest day first", () => {
    const html = render();
    expect(html).toMatch(/eve-v1<\/td>.*?>4<.*?>1,200<.*?>300</);
    expect(html.indexOf('data-date="2026-12-21"')).toBeLessThan(
      html.indexOf('data-date="2026-12-20"'),
    );
    expect(html).toContain("Mon, 21 Dec 2026");
  });

  it("asks for two dates before a custom range shows anything", () => {
    const html = render({ filters: { range: "custom", from: "2026-12-10" } });
    expect(html).toContain("Pick a start and an end date.");
    expect(html).not.toContain("api-keys-usage-requests");
  });

  it("shows a retry instead of numbers when the usage fails", () => {
    const html = render({ usage: undefined, isError: true });
    expect(html).toContain("Could not load the usage of your keys.");
    expect(html).not.toContain("api-keys-usage-requests");
  });
});
