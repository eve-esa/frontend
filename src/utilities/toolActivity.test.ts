import { describe, expect, it } from "vitest";
import {
  applyModelFallback,
  applyReasoning,
  applyToolCall,
  applyToolResult,
  closeReasoning,
  mcpServerForTool,
} from "./toolActivity";
import type { ToolActivityEntry } from "@/types";

describe("applyToolCall", () => {
  it("appends a running entry with the structured fields", () => {
    expect(
      applyToolCall(undefined, {
        type: "tool_call",
        tool: "dummy_get_text_summary",
        label: "Calling dummy get text summary",
        query: "solar wind",
      }),
    ).toEqual([
      {
        label: "Calling dummy get text summary",
        tool: "dummy_get_text_summary",
        query: "solar wind",
        server: "dummy_get_text_summary",
        state: "running",
      },
    ]);
  });

  it("falls back to content, then to a generic label, on old backends", () => {
    const fromContent = applyToolCall([], {
      type: "tool_call",
      content: "Calling tool effis_compute_metrics",
    });
    expect(fromContent[0].label).toBe("Calling tool effis_compute_metrics");
    expect(fromContent[0].tool).toBeUndefined();
    expect(fromContent[0].query).toBeUndefined();

    expect(applyToolCall([], { type: "tool_call" })[0].label).toBe(
      "Calling tool",
    );
  });

  it("does not mutate the previous activity array", () => {
    const before: ToolActivityEntry[] = [
      { label: "Calling a", tool: "a", state: "running" },
    ];
    const after = applyToolCall(before, { type: "tool_call", tool: "b" });
    expect(before).toHaveLength(1);
    expect(after).toHaveLength(2);
    expect(after).not.toBe(before);
  });
});

describe("applyToolResult", () => {
  it("completes the matching entry when two different tools run", () => {
    let activity = applyToolCall(undefined, { tool: "search", label: "a" });
    activity = applyToolCall(activity, { tool: "summarize", label: "b" });

    const after = applyToolResult(activity, { tool: "summarize" });
    expect(after.map((e) => [e.tool, e.state])).toEqual([
      ["search", "running"],
      ["summarize", "done"],
    ]);
    // The input array and its entries are left untouched.
    expect(activity[1].state).toBe("running");
  });

  it("completes the oldest running entry when the result has no tool", () => {
    let activity = applyToolCall(undefined, { tool: "search", label: "a" });
    activity = applyToolCall(activity, { tool: "summarize", label: "b" });

    const after = applyToolResult(activity, { status: "ok" });
    expect(after.map((e) => e.state)).toEqual(["done", "running"]);
  });

  it("is a no-op when nothing is running", () => {
    expect(applyToolResult(undefined, { tool: "search" })).toEqual([]);

    const settled: ToolActivityEntry[] = [
      { label: "a", tool: "search", state: "done" },
    ];
    expect(applyToolResult(settled, { tool: "search" })).toBe(settled);
  });

  it("completes repeated calls to the same tool in order", () => {
    let activity = applyToolCall(undefined, { tool: "search", query: "one" });
    activity = applyToolCall(activity, { tool: "search", query: "two" });

    activity = applyToolResult(activity, { tool: "search" });
    expect(activity.map((e) => [e.query, e.state])).toEqual([
      ["one", "done"],
      ["two", "running"],
    ]);

    activity = applyToolResult(activity, { tool: "search" });
    expect(activity.map((e) => e.state)).toEqual(["done", "done"]);
  });
});

describe("mcpServerForTool", () => {
  it("picks the selected server that prefixes the tool name", () => {
    expect(
      mcpServerForTool("eve_retrieval_retrieve", ["eve_retrieval", "geocode"]),
    ).toBe("eve_retrieval");
    expect(
      mcpServerForTool("geocode_geocode_place", ["eve_retrieval", "geocode"]),
    ).toBe("geocode");
  });

  it("prefers the longest match and needs a whole name before the _", () => {
    expect(mcpServerForTool("eve_retrieval_retrieve", ["eve", "eve_retrieval"])).toBe(
      "eve_retrieval",
    );
    expect(mcpServerForTool("geocodex_find", ["geocode"])).toBe("geocodex_find");
    expect(mcpServerForTool("geocode", ["geocode"])).toBe("geocode");
  });

  it("falls back to the tool name when no selected server matches", () => {
    expect(mcpServerForTool("serpapi_search_google", ["eve_retrieval"])).toBe(
      "serpapi_search_google",
    );
    expect(mcpServerForTool("serpapi_search_google", [])).toBe(
      "serpapi_search_google",
    );
  });
});

describe("applyToolCall request collections", () => {
  it("keeps the collections the request sent, which the backend forces on the retrieval call", () => {
    const [entry] = applyToolCall([], { type: "tool_call", tool: "eve_retrieval_retrieve", args: { query: "q" } }, [], 0, {
      public_collections: ["wiley"],
      private_collections: [],
    });
    expect(entry.requestCollections).toEqual({ public_collections: ["wiley"], private_collections: [] });
  });

  it("leaves the entry shape alone without them", () => {
    const [entry] = applyToolCall([], { type: "tool_call", tool: "eve_retrieval_retrieve" });
    expect("requestCollections" in entry).toBe(false);
  });
});

describe("applyReasoning", () => {
  it("appends fragments to the open think and starts a new one after a token", () => {
    const first = applyReasoning(undefined, "hm", 1_000);
    const grown = applyReasoning(first, "m", 1_100);
    expect(grown).toHaveLength(1);
    expect(grown[0]).toMatchObject({
      kind: "reasoning",
      state: "running",
      preview: "hmm",
      startedAtMs: 1_000,
    });

    const closed = closeReasoning(grown, 2_000);
    expect(closed[0]).toMatchObject({ state: "done", endedAtMs: 2_000 });
    const next = applyReasoning(closed, "again", 3_000);
    expect(next).toHaveLength(2);
    expect(next[1].preview).toBe("again");
  });

  it("closes the open think when a tool call starts", () => {
    const thinking = applyReasoning(undefined, "hmm", 1_000);
    const withCall = applyToolCall(thinking, { type: "tool_call", tool: "search" }, [], 2_000);
    expect(withCall[0]).toMatchObject({ kind: "reasoning", state: "done", endedAtMs: 2_000 });
    expect(withCall[1]).toMatchObject({ tool: "search", state: "running" });
  });
});

describe("applyModelFallback", () => {
  it("keeps the provider's reason for the switch", () => {
    const [entry] = applyModelFallback([], {
      type: "model_fallback",
      from: null,
      to: "fallback",
      reason: "agent_error",
      detail: "400: `temperature` is deprecated for this model.",
    });
    expect(entry).toMatchObject({
      kind: "model_fallback",
      modelTo: "fallback",
      fallbackReason: "agent_error",
      fallbackDetail: "400: `temperature` is deprecated for this model.",
    });
  });

  it("has no detail when the frame carries none", () => {
    const [entry] = applyModelFallback([], { to: "fallback", reason: "circuit_open" });
    expect(entry.fallbackDetail).toBeUndefined();
  });
});
