import { isAxiosError } from "axios";
import api from "./axios";
import { draftLabel, type DraftStatus } from "@/utilities/draftStatus";

export const endpoint = "/local-parser/drafts";

// pendingDocuments carries these same File instances across first-message navigation.
// Only the authenticated upload response supplies a handle. Byte progress alone cannot.
const handles = new WeakMap<File, string>();
export const rememberDraft = (file: File, token: string) => handles.set(file, token);
export const preparedToken = (file: File) => handles.get(file);
export const forgetPrepared = (file: File) => handles.delete(file);

export class DraftFailed extends Error {}

const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", abort);
      resolve();
    }, ms);
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) abort();
  });

/** Wait for the whole batch before claiming any file. Stop leaves the handles
 * intact so the composer can resume the same drafts without another upload. */
export async function waitForDrafts(
  files: File[],
  signal: AbortSignal,
  progress: (file: File, status: DraftStatus) => void,
) {
  const pending = new Set(files.filter((file) => preparedToken(file)));
  let retries = 0;
  while (pending.size) {
    signal.throwIfAborted();
    let delay = 600;
    try {
      const states = await Promise.all([...pending].map(async (file) => {
        const { data } = await api.get<DraftStatus>(endpoint + "/" + preparedToken(file), {
          signal, timeout: 15000,
        });
        return { file, data };
      }));
      signal.throwIfAborted();
      retries = 0;
      for (const { file, data } of states) {
        if (data.stage === "failed") {
          throw new DraftFailed(`${file.name}: ${draftLabel(data)}`);
        }
        if (data.stage === "ready") pending.delete(file);
        progress(file, data);
        if ((data.total ?? 0) > 50) delay = 1200;
      }
    } catch (error) {
      signal.throwIfAborted();
      const code = isAxiosError(error) ? error.response?.status : undefined;
      if (error instanceof DraftFailed || (code && code < 500) || ++retries > 4) throw error;
      delay = Math.min(1000 * 2 ** (retries - 1), 8000);
    }
    if (pending.size) await pause(delay, signal);
  }
}
