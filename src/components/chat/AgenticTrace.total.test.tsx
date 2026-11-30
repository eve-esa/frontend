// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { AgenticTraceStep } from "@/types";
import { messageTurnTotalS, turnTimeS, turnTotalS } from "@/utilities/agentSteps";
import { AgentSteps } from "./AgentSteps";
import { AgenticTrace } from "./AgenticTrace";

afterEach(cleanup);

type Turn = { trace: AgenticTraceStep[]; metadata?: unknown; stopped?: boolean };

// A deadline turn: the last recorded step ends at 1173 s, the turn took 1800 s.
const deadline: Turn = {
  trace: [
    { role: "assistant", content: "Looking.", latency_s: 100, started_at_s: 0 },
    { role: "assistant", content: "Done.", latency_s: 73, started_at_s: 1100 },
  ],
  metadata: { latencies: { total_latency: 1800 } },
};

// A Stop that cut a tool call which ran 23 s while the model node took 3 s.
const stoppedCut: Turn = {
  trace: [
    {
      role: "assistant",
      content: "",
      started_at_s: 0,
      latency_s: 3,
      tool_calls: [
        {
          id: "call-1",
          name: "execute",
          args: { code: "print(1)" },
          step: { tool_call_id: "call-1", kind: "builtin", status: "cancelled", duration_ms: 23030 },
        },
      ],
    },
  ] as unknown as AgenticTraceStep[],
  metadata: { latencies: { total_latency: 3 } },
  stopped: true,
};

// An answer stored before step timings: only the stored latency exists.
const legacy: Turn = {
  trace: [
    { role: "assistant", content: "", tool_calls: [{ id: "call-1", name: "execute", args: { code: "print(1)" } }] },
    { role: "tool", content: "1", tool_call_id: "call-1" },
  ] as unknown as AgenticTraceStep[],
  metadata: { latencies: { total_latency: 42 } },
};

const header = (turn: Turn) => {
  render(
    <AgentSteps
      trace={turn.trace}
      live={false}
      answerStarted={false}
      stopped={turn.stopped}
      workS={turnTimeS(turn.metadata)}
    />,
  );
  const text = screen.getByTestId("agent-steps-summary-head").textContent;
  cleanup();
  return text;
};

const panelTotal = (turn: Turn) => {
  const totalS = messageTurnTotalS(turn.trace, turn.metadata, turn.stopped);
  const { container } = render(<AgenticTrace onToggle={() => undefined} trace={turn.trace} totalS={totalS} />);
  // The header total, not the timeline's own end label.
  const value = /Total <\/span>([^<]*)</.exec(container.innerHTML)?.[1] ?? null;
  cleanup();
  return { totalS, value };
};

describe("turnTotalS", () => {
  it("takes the larger of the steps end and the stored turn time", () => {
    expect(turnTotalS(1173, 1800)).toBe(1800);
    expect(turnTotalS(1173, 900)).toBe(1173);
  });

  it("ignores the stored time for a stopped turn", () => {
    expect(turnTotalS(1173, 1800, true)).toBe(1173);
  });

  it("falls back to the stored time with no step timings, and to null with neither", () => {
    expect(turnTotalS(null, 42)).toBe(42);
    expect(turnTotalS(null, null)).toBeNull();
  });
});

describe("header and trace panel total", () => {
  it("agree for a deadline turn: the stored time is longer than the last step", () => {
    expect(header(deadline)).toBe("Worked for 30m 0s");
    const panel = panelTotal(deadline);
    expect(panel.totalS).toBe(1800);
    expect(panel.value).toBe("30 min 00 s");
  });

  it("agree for a stopped turn with a timed cut call", () => {
    expect(header(stoppedCut)).toBe("Stopped after 23s");
    const panel = panelTotal(stoppedCut);
    expect(panel.totalS).toBeCloseTo(23.03);
    expect(panel.value).toBe("23.0 s");
  });

  it("agree for a legacy trace: the stored latency", () => {
    expect(header(legacy)).toBe("Worked for 42s");
    const panel = panelTotal(legacy);
    expect(panel.totalS).toBe(42);
    expect(panel.value).toBe("42.0 s");
  });

  it("show nothing in the panel when no time exists at all", () => {
    expect(panelTotal({ trace: legacy.trace }).value).toBeNull();
  });
});

describe("TraceTimeline label", () => {
  it("says the steps end, not a total", () => {
    const { container } = render(
      <AgenticTrace onToggle={() => undefined} trace={deadline.trace} totalS={1800} />,
    );
    const label = container.querySelector('[role="group"]')?.getAttribute("aria-label");
    expect(label).toBe("Timeline, steps end at 19 min 33 s");
  });
});
