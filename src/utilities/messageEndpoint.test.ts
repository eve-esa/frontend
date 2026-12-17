import { describe, expect, it } from "vitest";
import { resolveMessageEndpoint } from "./messageEndpoint";

describe("resolveMessageEndpoint", () => {
  it("targets the agentic streaming endpoint when no MCP server is selected", () => {
    expect(
      resolveMessageEndpoint("conv-1", [], [], "stream"),
    ).toEqual({
      url: "/conversations/conv-1/stream-generate-agentic",
      extraPayload: {},
    });
  });

  it("targets the agentic non-streaming endpoint when no MCP server is selected", () => {
    expect(
      resolveMessageEndpoint("conv-1", [], [], "sync"),
    ).toEqual({
      url: "/conversations/conv-1/generate-agentic",
      extraPayload: {},
    });
  });

  it("targets the agentic streaming endpoint and attaches server names when selected", () => {
    expect(
      resolveMessageEndpoint(
        "conv-1",
        ["weather", "search"],
        [],
        "stream"),
    ).toEqual({
      url: "/conversations/conv-1/stream-generate-agentic",
      extraPayload: { public_mcp_servers: ["weather", "search"] },
    });
  });

  it("targets the agentic non-streaming endpoint and attaches server names when selected", () => {
    expect(
      resolveMessageEndpoint("conv-1", ["weather"], [], "sync"),
    ).toEqual({
      url: "/conversations/conv-1/generate-agentic",
      extraPayload: { public_mcp_servers: ["weather"] },
    });
  });

  it("sends skills and still sends public_mcp_servers", () => {
    expect(
      resolveMessageEndpoint(
        "conv-1",
        ["weather"],
        ["roll-dice"],
        "stream"),
    ).toEqual({
      url: "/conversations/conv-1/stream-generate-agentic",
      extraPayload: {
        public_mcp_servers: ["weather"],
        skills: ["roll-dice"],
      },
    });
    expect(
      resolveMessageEndpoint(
        "conv-1",
        ["weather"],
        ["roll-dice"],
        "sync").extraPayload,
    ).toEqual({
      public_mcp_servers: ["weather"],
      skills: ["roll-dice"],
    });
  });

  it("omits skills when none are selected", () => {
    expect(
      resolveMessageEndpoint("conv-1", ["weather"], [], "stream")
        .extraPayload,
    ).toEqual({ public_mcp_servers: ["weather"] });
    expect(
      resolveMessageEndpoint("conv-1", [], [], "sync").extraPayload,
    ).toEqual({});
  });

  it("keeps working without a conversation id (new conversation flow)", () => {
    expect(
      resolveMessageEndpoint(undefined, [], [], "stream"),
    ).toEqual({
      url: "/conversations/undefined/stream-generate-agentic",
      extraPayload: {},
    });
  });
});

describe("the classic routes are gone", () => {
  it("never targets stream_messages or messages, in either mode", () => {
    for (const mode of ["stream", "sync"] as const) {
      const { url } = resolveMessageEndpoint("conv-1", [], [], mode);
      expect(url).not.toMatch(/\/(stream_messages|messages)$/);
    }
  });

  it("adds auto_select in auto mode and keeps the list for older backends", () => {
    expect(
      resolveMessageEndpoint("conv-1", ["weather"], [], "stream", true)
        .extraPayload,
    ).toEqual({ public_mcp_servers: ["weather"], auto_select: true });
  });
});
