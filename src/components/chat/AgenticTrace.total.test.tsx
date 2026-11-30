import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { AgenticTraceStep } from "@/types";
import { traceTotalS } from "@/utilities/agentSteps";
import { AgenticTrace } from "./AgenticTrace";

// A deadline turn: the last recorded step ends at 1173 s.
const trace: AgenticTraceStep[] = [
  { role: "assistant", content: "Looking.", latency_s: 100, started_at_s: 0 },
  { role: "assistant", content: "Done.", latency_s: 73, started_at_s: 1100 },
];

// The header total, not the timeline's own end label.
const headerTotal = (html: string) => /Total <\/span>([^<]*)</.exec(html)?.[1];

const render = (props: { metadata?: unknown; stopped?: boolean }) =>
  renderToStaticMarkup(
    <AgenticTrace onToggle={() => undefined} trace={trace} {...props} />,
  );

describe("traceTotalS", () => {
  it("takes the larger of the last step end and the stored turn time", () => {
    expect(traceTotalS(1173, { latencies: { total_latency: 1800 } })).toBe(1800);
    expect(traceTotalS(1173, { latencies: { total_latency: 900 } })).toBe(1173);
  });

  it("falls back to the first token latency like the header", () => {
    expect(traceTotalS(10, { latencies: { first_token_latency: 40 } })).toBe(40);
  });

  it("keeps the trace end without latencies", () => {
    expect(traceTotalS(1173, undefined)).toBe(1173);
    expect(traceTotalS(1173, { latencies: {} })).toBe(1173);
  });

  it("ignores the stored time for a stopped turn", () => {
    expect(traceTotalS(1173, { latencies: { total_latency: 1800 } }, true)).toBe(1173);
  });

  it("keeps null for a legacy trace", () => {
    expect(traceTotalS(null, { latencies: { total_latency: 1800 } })).toBeNull();
  });
});

describe("AgenticTrace total", () => {
  const metadata = { latencies: { total_latency: 1800 } };

  it("shows the stored turn time when it is longer than the trace", () => {
    expect(headerTotal(render({ metadata }))).toBe("30 min 00 s");
  });

  it("shows the trace end when there are no latencies", () => {
    expect(headerTotal(render({}))).toBe("19 min 33 s");
  });

  it("follows the header for a stopped turn", () => {
    expect(headerTotal(render({ metadata, stopped: true }))).toBe("19 min 33 s");
  });
});
