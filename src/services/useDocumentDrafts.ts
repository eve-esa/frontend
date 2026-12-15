import { useCallback, useEffect, useRef, useState } from "react";
import { isAxiosError } from "axios";
import api from "./axios";
import { canSubmitDraft, type DraftStatus } from "@/utilities/draftStatus";
import { endpoint, forgetPrepared, preparedToken, rememberDraft } from "./documentDrafts";

const enabled = import.meta.env.VITE_LOCAL_DOCUMENT_DRAFTS === "true";

type Task = { controller: AbortController; token?: string; timer?: number };

function cancel(task: Task, keep = false) {
  task.controller.abort();
  window.clearTimeout(task.timer);
  if (task.token && !keep) {
    void api.delete(endpoint + "/" + task.token).catch(() => undefined);
  }
}

export function useDocumentDrafts(files: File[]) {
  const tasks = useRef(new Map<File, Task>());
  const [statuses, setStatuses] = useState(new Map<File, DraftStatus>());
  const release = useCallback((file: File, keep = false) => {
    const task = tasks.current.get(file);
    tasks.current.delete(file);
    if (task) cancel(task, keep);
    if (!keep) forgetPrepared(file);
    setStatuses((prev) => {
      const next = new Map(prev);
      next.delete(file);
      return next;
    });
  }, []);

  const prepare = useCallback(async (file: File) => {
    const task: Task = { controller: new AbortController() };
    tasks.current.set(file, task);
    const signal = task.controller.signal;
    const update = (state: DraftStatus) => {
      if (!signal.aborted) setStatuses((prev) => new Map(prev).set(file, state));
    };
    const failed = (err: unknown) => {
      if (signal.aborted) return;
      const detail = isAxiosError(err) ? err.response?.data?.detail : undefined;
      update({ stage: "failed", message: typeof detail === "string" ? detail : "Could not prepare this file." });
    };
    const poll = async () => {
      try {
        const { data } = await api.get<DraftStatus>(endpoint + "/" + task.token, { signal });
        if (signal.aborted) return;
        update(data);
        if (data.stage === "failed") return;
        const delay = data.stage === "ready" ? 240000 : (data.total ?? 0) > 50 ? 1200 : 400;
        task.timer = window.setTimeout(poll, delay);
      } catch (error) {
        failed(error);
      }
    };
    // Stop or a refused send returns the same file to the composer.
    task.token = preparedToken(file);
    if (task.token) {
      await poll();
      return;
    }
    update({ stage: "upload", done: 0 });
    try {
      const form = new FormData();
      form.append("file", file);
      const { data } = await api.post<{ token: string }>(endpoint, form, {
        signal,
        headers: { "Content-Type": "multipart/form-data" },
        onUploadProgress: ({ loaded, total }) => {
          if (total && !task.token) update({ stage: "upload", done: Math.round(100 * loaded / total) });
        },
      });
      task.token = data.token;
      if (signal.aborted) return cancel(task);
      rememberDraft(file, data.token);
      update({ stage: "queued" });
      await poll();
    } catch (error) {
      failed(error);
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    for (const file of tasks.current.keys()) {
      if (!files.includes(file)) release(file);
    }
    for (const file of files) {
      if (!tasks.current.has(file)) void prepare(file);
    }
  }, [files, prepare, release]);

  useEffect(() => {
    const active = tasks.current;
    return () => {
      for (const [file, task] of active) {
        cancel(task);
        forgetPrepared(file);
      }
      active.clear();
    };
  }, []);

  return {
    statuses,
    blocked: enabled && files.some((file) => !canSubmitDraft(statuses.get(file))),
    retry: (file: File) => {
      release(file);
      void prepare(file);
    },
    handOff: () => {
      if (enabled) files.forEach((file) => release(file, true));
    },
  };
}
