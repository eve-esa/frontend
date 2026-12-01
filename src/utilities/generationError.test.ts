import { describe, expect, it } from "vitest";
import {
  formatLimit,
  generationErrorText,
  partialAnswerNotice,
  readGenerationError,
} from "./generationError";

describe("formatLimit", () => {
  it("names whole hours, minutes and seconds", () => {
    expect(formatLimit(1800)).toBe("30 minutes");
    expect(formatLimit(120)).toBe("2 minutes");
    expect(formatLimit(60)).toBe("1 minute");
    expect(formatLimit(3600)).toBe("1 hour");
    expect(formatLimit(45)).toBe("45 seconds");
    expect(formatLimit(90)).toBe("about 2 minutes");
  });

  it("is null for anything that is not a positive number", () => {
    for (const value of [undefined, null, 0, -5, Number.NaN, "1800"]) {
      expect(formatLimit(value)).toBeNull();
    }
  });
});

describe("generationErrorText", () => {
  it("names the turn limit when the whole turn ran out of time", () => {
    expect(generationErrorText({ code: "turn_deadline", limit_s: 1800 })).toBe(
      "The answer was stopped after 30 minutes, the time limit for one turn. Retry, or ask a narrower question.",
    );
    expect(generationErrorText({ code: "turn_deadline" })).toContain("time allowed for one turn");
  });

  it("names the model wait when the model did not respond", () => {
    expect(generationErrorText({ code: "timeout", limit_s: 120 })).toBe(
      "The model did not respond within 2 minutes, so the answer was stopped. It may be busy or warming up: retry in a moment.",
    );
    expect(generationErrorText({ code: "timeout" })).toBe(
      "The model did not answer in time. It may be warming up: retry in a moment.",
    );
  });

  it("keeps the empty-answer and generic copy, and treats unknown codes as generic", () => {
    expect(generationErrorText({ code: "empty_answer" })).toBe("The model returned an empty answer. Retry in a moment.");
    expect(generationErrorText({ code: "upstream_error" })).toBe("Something went wrong! Retry please your request.");
    expect(generationErrorText({ code: "something_new" })).toBe("Something went wrong! Retry please your request.");
    expect(generationErrorText(undefined)).toBe("Something went wrong! Retry please your request.");
  });
});

describe("partialAnswerNotice", () => {
  it("tells the user a partial answer was cut by either timeout", () => {
    expect(partialAnswerNotice({ code: "turn_deadline", limit_s: 1800 })).toBe(
      "Stopped after 30 minutes, the time limit for one turn: the answer above is incomplete. Retry, or ask a narrower question.",
    );
    expect(partialAnswerNotice({ code: "timeout", limit_s: 120 })).toBe(
      "The model stopped responding (no reply within 2 minutes): the answer above is incomplete. Retry in a moment.",
    );
    expect(partialAnswerNotice({ code: "timeout" })).toContain("the answer above is incomplete");
  });

  it("stays quiet for other failures and for no failure", () => {
    expect(partialAnswerNotice({ code: "upstream_error" })).toBeNull();
    expect(partialAnswerNotice({ code: "empty_answer" })).toBeNull();
    expect(partialAnswerNotice(null)).toBeNull();
  });
});

describe("readGenerationError", () => {
  it("reads the code and the limit off an error event or a final's error", () => {
    expect(readGenerationError({ type: "error", code: "turn_deadline", message: "x", limit_s: 1800 })).toEqual({
      code: "turn_deadline",
      limit_s: 1800,
    });
    expect(readGenerationError({ code: "timeout" })).toEqual({ code: "timeout" });
  });

  it("is null without a string code", () => {
    expect(readGenerationError(undefined)).toBeNull();
    expect(readGenerationError({ limit_s: 10 })).toBeNull();
    expect(readGenerationError("timeout")).toBeNull();
  });
});
