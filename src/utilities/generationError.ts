/**
 * User copy for a failed generation, keyed on the backend's error code
 * (backend docs/api/generation-errors.md). `limit_s`, when the backend sends
 * it, names the limit that was hit: the whole-turn deadline for
 * `turn_deadline`, the wait for the model's answer for `timeout`.
 */

export type GenerationErrorInfo = {
  code?: string;
  limit_s?: number;
};

/** "30 minutes", "2 minutes", "90 seconds", "1 hour"; null when unknown. */
export const formatLimit = (seconds: unknown): string | null => {
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds <= 0) return null;
  const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;
  if (seconds >= 3600 && seconds % 3600 === 0) return plural(seconds / 3600, "hour");
  if (seconds >= 60 && seconds % 60 === 0) return plural(seconds / 60, "minute");
  if (seconds < 60) return plural(Number(seconds.toFixed(1)), "second");
  return `about ${plural(Math.round(seconds / 60), "minute")}`;
};

/** The error for a turn that produced no answer at all (inline and toast). */
export const generationErrorText = (error: GenerationErrorInfo | null | undefined): string => {
  const limit = formatLimit(error?.limit_s);
  switch (error?.code) {
    case "turn_deadline":
      return limit
        ? `The answer was stopped after ${limit}, the time limit for one turn. Retry, or ask a narrower question.`
        : "The answer took longer than the time allowed for one turn and was stopped. Retry, or ask a narrower question.";
    case "timeout":
      return limit
        ? `The model did not respond within ${limit}, so the answer was stopped. It may be busy or warming up: retry in a moment.`
        : "The model did not answer in time. It may be warming up: retry in a moment.";
    case "empty_answer":
      return "The model returned an empty answer. Retry in a moment.";
    default:
      return "Something went wrong! Retry please your request.";
  }
};

/**
 * The line under a partial answer that a timeout cut: without it the answer
 * just ends and the user cannot tell it is incomplete. Null for any other
 * failure, which keeps today's behaviour.
 */
export const partialAnswerNotice = (error: GenerationErrorInfo | null | undefined): string | null => {
  const limit = formatLimit(error?.limit_s);
  switch (error?.code) {
    case "turn_deadline":
      return limit
        ? `Stopped after ${limit}, the time limit for one turn: the answer above is incomplete. Retry, or ask a narrower question.`
        : "Stopped at the time limit for one turn: the answer above is incomplete. Retry, or ask a narrower question.";
    case "timeout":
      return limit
        ? `The model stopped responding (no reply within ${limit}): the answer above is incomplete. Retry in a moment.`
        : "The model stopped responding in time: the answer above is incomplete. Retry in a moment.";
    default:
      return null;
  }
};

/** `{code, limit_s}` read off an SSE `error` event or a `final` event's `error`. */
export const readGenerationError = (value: unknown): GenerationErrorInfo | null => {
  if (!value || typeof value !== "object") return null;
  const { code, limit_s } = value as Record<string, unknown>;
  if (typeof code !== "string") return null;
  return typeof limit_s === "number" ? { code, limit_s } : { code };
};
