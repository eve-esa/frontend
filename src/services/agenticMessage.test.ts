import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installMemoryLocalStorage } from "@/test-utils/memoryLocalStorage";
import { stubRuntimeConfig } from "@/test-utils/runtimeConfigStub";
import type { AdvancedSettingsValidation } from "@/utilities/advancedSettingsSchema";
import type { ModelListResponse } from "@/types";
import { resolveMessageEndpoint } from "@/utilities/messageEndpoint";
import {
  LOCAL_STORAGE_MCP_SERVERS,
  LOCAL_STORAGE_MODEL_SELECTION,
  LOCAL_STORAGE_PRIVATE_COLLECTIONS,
  LOCAL_STORAGE_PUBLIC_COLLECTIONS,
  LOCAL_STORAGE_SETTINGS,
  LOCAL_STORAGE_SKILLS,
} from "@/utilities/localStorage";

const MODELS: ModelListResponse = {
  platform: [
    { id: "eve-instruct", llm_type: "main", display_name: "EVE-Instruct" },
  ],
  providers: [],
  custom: [],
};

const SETTINGS: AdvancedSettingsValidation = {
  score_threshold: 0.42,
  temperature: 0.3,
  k: 7,
};

const seed = (key: string, value: unknown) =>
  localStorage.setItem(key, JSON.stringify(value));

// What these suites describe is the request an enabled toolkit selection and an
// enabled private collection produce, so both flags are on for every case here.
// The flags themselves are covered in utilities/runtimeConfig.test.
let buildGenerationPayload: typeof import("./agenticMessage").buildGenerationPayload;
let getSelectedMcpServerNames: typeof import("@/utilities/mcpServers").getSelectedMcpServerNames;
let getSelectedSkillNames: typeof import("@/utilities/skills").getSelectedSkillNames;

// Mirrors useSendRequest: settings come from the caller (read from storage),
// the endpoint is always agentic, MCP selection only fills public_mcp_servers,
// skill selection only fills skills, and collections are read by the builder.
const buildRequest = (conversationId: string) => {
  const settings = JSON.parse(
    localStorage.getItem(LOCAL_STORAGE_SETTINGS) as string,
  ) as AdvancedSettingsValidation;
  const mcpServers = getSelectedMcpServerNames();
  const skills = getSelectedSkillNames();
  const { url, extraPayload } = resolveMessageEndpoint(
    conversationId,
    mcpServers,
    skills,
    "stream",
  );
  return {
    url,
    payload: {
      ...buildGenerationPayload({ query: "hello", settings, models: MODELS }),
      ...extraPayload,
    },
  };
};

beforeEach(async () => {
  stubRuntimeConfig({
    FEATURE_TOOLKITS: "true",
    FEATURE_PRIVATE_COLLECTIONS: "true",
  });
  ({ buildGenerationPayload } = await import("./agenticMessage"));
  ({ getSelectedMcpServerNames } = await import("@/utilities/mcpServers"));
  ({ getSelectedSkillNames } = await import("@/utilities/skills"));

  installMemoryLocalStorage();
  seed(LOCAL_STORAGE_SETTINGS, SETTINGS);
  seed(LOCAL_STORAGE_MODEL_SELECTION, { type: "platform", id: "eve-instruct" });
  seed(LOCAL_STORAGE_PUBLIC_COLLECTIONS, ["wikipedia-512", "EVE open access"]);
  seed(LOCAL_STORAGE_PRIVATE_COLLECTIONS, ["my-private"]);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("agentic request (no MCP servers)", () => {
  it("hits stream-generate-agentic with exactly the enabled collections", () => {
    seed(LOCAL_STORAGE_MCP_SERVERS, []);

    expect(buildRequest("conv-1")).toEqual({
      url: "/conversations/conv-1/stream-generate-agentic",
      payload: {
        query: "hello",
        score_threshold: 0.42,
        temperature: 0.3,
        k: 7,
        llm_type: "main",
        public_collections: ["wikipedia-512", "EVE open access"],
        private_collections: ["my-private"],
      },
    });
  });

  it("attaches retrieval when the MCP key is absent (a clean browser)", () => {
    expect(buildRequest("conv-1").payload).toMatchObject({
      public_mcp_servers: ["eve_retrieval"],
    });
  });

  it("omits public_mcp_servers when the MCP selection is empty", () => {
    seed(LOCAL_STORAGE_MCP_SERVERS, []);

    const { url, payload } = buildRequest("conv-1");

    expect(url).toBe("/conversations/conv-1/stream-generate-agentic");
    expect(payload).not.toHaveProperty("public_mcp_servers");
    expect(payload).not.toHaveProperty("skills");
  });
});

describe("agentic request (MCP servers selected)", () => {
  it("hits stream-generate-agentic and attaches public_mcp_servers", () => {
    seed(LOCAL_STORAGE_MCP_SERVERS, ["weather"]);

    expect(buildRequest("conv-2")).toEqual({
      url: "/conversations/conv-2/stream-generate-agentic",
      payload: {
        query: "hello",
        score_threshold: 0.42,
        temperature: 0.3,
        k: 7,
        llm_type: "main",
        public_collections: ["wikipedia-512", "EVE open access"],
        private_collections: ["my-private"],
        public_mcp_servers: ["weather"],
      },
    });
  });

  it("omits skills when none are selected", () => {
    seed(LOCAL_STORAGE_MCP_SERVERS, ["weather"]);
    seed(LOCAL_STORAGE_SKILLS, []);

    const { payload } = buildRequest("conv-2");

    expect(payload).not.toHaveProperty("skills");
    expect(payload).toMatchObject({ public_mcp_servers: ["weather"] });
  });

  it("sends roll-dice and still sends public_mcp_servers", () => {
    seed(LOCAL_STORAGE_MCP_SERVERS, ["weather"]);
    seed(LOCAL_STORAGE_SKILLS, ["roll-dice"]);

    expect(buildRequest("conv-2").payload).toMatchObject({
      public_mcp_servers: ["weather"],
      skills: ["roll-dice"],
    });
  });
});

describe("collection selection in the payload", () => {
  it("leaves disabled collection ids out", () => {
    seed(LOCAL_STORAGE_PUBLIC_COLLECTIONS, ["wikipedia-512"]);

    expect(buildRequest("conv-1").payload.public_collections).toEqual([
      "wikipedia-512",
    ]);
  });

  it("sends public_collections: [] when everything is disabled", () => {
    seed(LOCAL_STORAGE_PUBLIC_COLLECTIONS, []);
    seed(LOCAL_STORAGE_PRIVATE_COLLECTIONS, []);

    const { payload } = buildRequest("conv-1");

    expect(payload).toHaveProperty("public_collections", []);
    expect(payload).toHaveProperty("private_collections", []);
  });

  it("sends public_collections: [] when the key is missing", () => {
    localStorage.removeItem(LOCAL_STORAGE_PUBLIC_COLLECTIONS);

    expect(buildRequest("conv-1").payload).toHaveProperty(
      "public_collections",
      [],
    );
  });
});

describe("settings pass-through", () => {
  it("forwards k and score_threshold untouched", () => {
    seed(LOCAL_STORAGE_SETTINGS, { ...SETTINGS, k: 12, score_threshold: 0.9 });

    const { payload } = buildRequest("conv-1");

    expect(payload.k).toBe(12);
    expect(payload.score_threshold).toBe(0.9);
  });
});

describe("classification filters with the flag off", () => {
  const PERSPECTIVES = {
    thematic_perspective: { label: "Climate", value: "climate" },
    scientific_and_technical: { label: "Sensors", value: "sensors" },
    market_perspective: { label: "Agriculture", value: "agriculture" },
  };

  let adaptSettingsForRequest: typeof import("@/utilities/helpers").adaptSettingsForRequest;
  let readStoredSettings: typeof import("@/utilities/messageDefaultSettings").readStoredSettings;

  // The whole path a perspective would have to travel to reach the backend:
  // Chat reads storage and adapts, useSendRequest builds the payload from what
  // it is handed. Both with and without MCP servers run through it; only
  // public_mcp_servers differs.
  const sentRequest = (conversationId: string) => {
    const settings = { ...adaptSettingsForRequest(readStoredSettings()) };
    const { url, extraPayload } = resolveMessageEndpoint(
      conversationId,
      getSelectedMcpServerNames(),
      getSelectedSkillNames(),
      "stream",
    );
    const payload: Record<string, unknown> = {
      ...buildGenerationPayload({ query: "hello", settings, models: MODELS }),
      ...extraPayload,
    };
    return { url, payload };
  };

  const mustKeys = (payload: Record<string, unknown>) => {
    const requestFilters = payload.filters as
      | { must?: { key: string }[] }
      | undefined;
    return (requestFilters?.must ?? []).map((entry) => entry.key);
  };

  beforeEach(async () => {
    stubRuntimeConfig({
      FEATURE_TOOLKITS: "true",
      FEATURE_CLASSIFICATION_FILTERS: "false",
    });
    ({ buildGenerationPayload } = await import("./agenticMessage"));
    ({ getSelectedMcpServerNames } = await import("@/utilities/mcpServers"));
    ({ getSelectedSkillNames } = await import("@/utilities/skills"));
    ({ adaptSettingsForRequest } = await import("@/utilities/helpers"));
    ({ readStoredSettings } = await import(
      "@/utilities/messageDefaultSettings"
    ));

    installMemoryLocalStorage();
    // n_citations is the control: an unrelated filter the flag must not touch.
    // journal is a value stored before that filter was removed: it must not
    // reach the request in any form.
    seed(LOCAL_STORAGE_SETTINGS, {
      ...SETTINGS,
      ...PERSPECTIVES,
      n_citations: 5,
      journal: "Nature",
    });
    seed(LOCAL_STORAGE_MODEL_SELECTION, {
      type: "platform",
      id: "eve-instruct",
    });
  });

  it("keeps the three perspectives out of the agentic request with no MCP servers", () => {
    seed(LOCAL_STORAGE_MCP_SERVERS, []);
    const { url, payload } = sentRequest("conv-1");

    expect(url).toBe("/conversations/conv-1/stream-generate-agentic");
    expect(mustKeys(payload)).toEqual(["n_citations"]);
    expect(JSON.stringify(payload)).not.toContain("journal");
  });

  it("keeps them out of the agentic request too", () => {
    seed(LOCAL_STORAGE_MCP_SERVERS, ["weather"]);

    const { url, payload } = sentRequest("conv-2");

    expect(url).toBe("/conversations/conv-2/stream-generate-agentic");
    expect(mustKeys(payload)).toEqual(["n_citations"]);
    expect(JSON.stringify(payload)).not.toContain("journal");
  });

  it("leaves the stored perspectives where they are", () => {
    sentRequest("conv-1");

    expect(
      JSON.parse(localStorage.getItem(LOCAL_STORAGE_SETTINGS) as string),
    ).toMatchObject(PERSPECTIVES);
  });
});

describe("buildMessageRequest", () => {
  let buildMessageRequest: typeof import("./agenticMessage").buildMessageRequest;

  const ATTACHMENT = {
    id: "art-1",
    url: "/artifacts/art-1",
    filename: "map.png",
    content_type: "image/png",
  };

  const GENERATION_FIELDS = {
    query: "hello",
    score_threshold: 0.42,
    temperature: 0.3,
    k: 7,
    llm_type: "main",
    public_collections: ["wikipedia-512", "EVE open access"],
    private_collections: ["my-private"],
  };

  const request = (
    mode: "stream" | "sync",
    mcpServers: string[],
    attachments?: (typeof ATTACHMENT)[],
    skills: string[] = [],
  ) =>
    buildMessageRequest({
      conversationId: "conv-1",
      mode,
      mcpServers,
      skills,
      attachments,
      query: "hello",
      settings: SETTINGS,
      models: MODELS,
    });

  beforeEach(async () => {
    ({ buildMessageRequest } = await import("./agenticMessage"));
  });

  it("agentic streaming: stream-generate-agentic with the MCP servers and attachments", () => {
    expect(request("stream", ["eve_retrieval"], [ATTACHMENT])).toEqual({
      url: "/conversations/conv-1/stream-generate-agentic",
      payload: {
        ...GENERATION_FIELDS,
        artifact_ids: ["art-1"],
        public_mcp_servers: ["eve_retrieval"],
      },
    });
  });

  it("a selected custom model reaches the payload", () => {
    const withCustom: ModelListResponse = {
      ...MODELS,
      custom: [
        {
          id: "byok-1",
          display_name: "My model",
          provider_id: "openai",
          catalog_model_id: "gpt",
          provider_display_name: "OpenAI",
          model_display_name: "GPT",
          model_name: "gpt",
          has_api_key: true,
          created_at: "2026-10-01T00:00:00Z",
          updated_at: "2026-10-01T00:00:00Z",
        },
      ],
    };
    const custom = { type: "custom" as const, id: "byok-1" };
    const build = (models?: ModelListResponse) =>
      buildMessageRequest({
        conversationId: "conv-1",
        mode: "stream",
        mcpServers: [],
        skills: [],
        query: "hello",
        settings: SETTINGS,
        modelSelection: custom,
        models,
      }).payload;

    expect(build(withCustom)).toMatchObject({ custom_model_id: "byok-1" });
  });

  it("agentic blocking: generate-agentic, no artifact_ids without attachments", () => {
    const { url, payload } = request("sync", ["eve_retrieval"], []);

    expect(url).toBe("/conversations/conv-1/generate-agentic");
    expect(payload).not.toHaveProperty("artifact_ids");
    expect(payload).toMatchObject({ public_mcp_servers: ["eve_retrieval"] });
    expect(payload).not.toHaveProperty("skills");
  });

  it("agentic streaming sends skills and still sends public_mcp_servers", () => {
    expect(
      request(
        "stream",
        ["eve_retrieval"],
        [ATTACHMENT],
        ["roll-dice"],
      ),
    ).toEqual({
      url: "/conversations/conv-1/stream-generate-agentic",
      payload: {
        ...GENERATION_FIELDS,
        artifact_ids: ["art-1"],
        public_mcp_servers: ["eve_retrieval"],
        skills: ["roll-dice"],
      },
    });
  });
});

// The time the turn was held for its documents rides on the request, so the
// stored turn time matches the live clock that ran from the send.
describe("document wait in the payload", () => {
  it("counts the seconds from the send to the agent request, to the millisecond", async () => {
    const { documentWaitSeconds } = await import("./agenticMessage");
    expect(documentWaitSeconds(1_000, 151_234.6)).toBe(150.235);
  });

  it("never goes below 0 or past the 65 min the parse wait allows", async () => {
    const { documentWaitSeconds } = await import("./agenticMessage");
    expect(documentWaitSeconds(5_000, 1_000)).toBe(0);
    expect(documentWaitSeconds(0, 2 * 60 * 60 * 1000)).toBe(65 * 60);
  });

  it("sends document_wait_seconds only when the turn waited", async () => {
    const { buildMessageRequest } = await import("./agenticMessage");
    const request = (documentWaitS?: number) =>
      buildMessageRequest({
        conversationId: "conv-1",
        mode: "stream",
        mcpServers: [],
        skills: [],
        query: "explain this doc",
        settings: SETTINGS,
        models: MODELS,
        documentIds: ["d1"],
        documentWaitS,
      }).payload;

    expect(request(150.5)).toMatchObject({ document_ids: ["d1"], document_wait_seconds: 150.5 });
    expect(request(0)).not.toHaveProperty("document_wait_seconds");
    expect(request(undefined)).not.toHaveProperty("document_wait_seconds");
  });
});
