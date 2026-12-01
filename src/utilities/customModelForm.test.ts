import { describe, expect, it } from "vitest";
import {
  apiErrorCode,
  buildUpdatePayload,
  describeModel,
  emptyCustomModelForm,
} from "./customModelForm";
import type { ApiError } from "@/types";

describe("buildUpdatePayload", () => {
  it("includes every field when all are present", () => {
    expect(
      buildUpdatePayload("model-1", {
        provider_id: "openai",
        model_name: "gpt-4o",
        api_key: "sk-secret",
      }),
    ).toEqual({ id: "model-1", model_name: "gpt-4o", api_key: "sk-secret" });
  });

  it("never sends a display name", () => {
    const payload = buildUpdatePayload("model-1", {
      provider_id: "openai",
      model_name: "gpt-4o",
      api_key: "sk-secret",
    });
    expect(payload).not.toHaveProperty("display_name");
  });

  it("omits model_name when it is blank so the API never gets an empty one", () => {
    const payload = buildUpdatePayload("model-1", {
      provider_id: "openai",
      model_name: "",
      api_key: "sk-secret",
    });
    expect(payload).not.toHaveProperty("model_name");
    expect(payload).toEqual({ id: "model-1", api_key: "sk-secret" });
  });

  it("omits api_key when it is blank so the stored secret is not overwritten", () => {
    const payload = buildUpdatePayload("model-1", {
      provider_id: "openai",
      model_name: "gpt-4o",
      api_key: "",
    });
    expect(payload).not.toHaveProperty("api_key");
    expect(payload).toEqual({ id: "model-1", model_name: "gpt-4o" });
  });

  it("always carries the id even when the form is empty", () => {
    expect(buildUpdatePayload("model-1", emptyCustomModelForm())).toEqual({
      id: "model-1",
    });
  });
});

describe("describeModel", () => {
  it("lists context, max output, price and capabilities when all are known", () => {
    expect(
      describeModel({
        context_window: 200000,
        max_output_tokens: 64000,
        input_cost_per_mtok: 3,
        output_cost_per_mtok: 15,
        reasoning: true,
        tool_call: true,
        vision: true,
      }),
    ).toEqual([
      "200k context",
      "64k max output",
      "$3 / $15 per 1M tokens in/out",
      "Reasoning, tools, vision",
    ]);
  });

  it("leaves out what is missing, null or off", () => {
    expect(
      describeModel({
        context_window: 1048576,
        max_output_tokens: null,
        input_cost_per_mtok: 0.25,
        reasoning: false,
        vision: true,
      }),
    ).toEqual(["1M context", "$0.25 per 1M tokens in", "Vision"]);
    expect(describeModel({})).toEqual([]);
  });

  it("uses no middle dot or em-dash", () => {
    const text = describeModel({
      context_window: 8192,
      input_cost_per_mtok: 1,
      output_cost_per_mtok: 2,
      reasoning: true,
    }).join(" ");
    expect(text).not.toMatch(/[\u00b7\u2014;]/);
  });
});

describe("apiErrorCode", () => {
  const error = (detail: unknown) =>
    ({ response: { status: 409, data: { detail } } }) as unknown as ApiError;

  it("reads the code of an object detail", () => {
    expect(apiErrorCode(error({ code: "custom_model_exists", message: "x" }))).toBe(
      "custom_model_exists",
    );
  });

  it("is undefined for a string detail or no response", () => {
    expect(apiErrorCode(error("nope"))).toBeUndefined();
    expect(apiErrorCode({} as ApiError)).toBeUndefined();
  });
});
