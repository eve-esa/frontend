import { useEffect } from "react";
import type { ImageAttachment, ModelSelection } from "@/types";
import { preparedToken, rememberDraft } from "./documentDrafts";
import { MAX_WAIT_MS } from "./documentWait";

/**
 * A question waiting for its documents is not on the backend yet: it is sent once
 * they are parsed. This tab's sessionStorage keeps it meanwhile, with the handles of
 * the drafts, so a reload goes on waiting instead of losing it.
 */
const key = (conversationId: string) => `eve-pending-turn-${conversationId}`;

export type PendingTurn<Settings> = {
  query: string;
  settings: Settings;
  modelSelection?: ModelSelection;
  attachments?: ImageAttachment[];
  documentFiles: File[];
  /** When the user pressed Send (ms): the resend keeps it, so its clock and wait run from there. */
  sentAt?: number;
};

/** *sentAt* when it can be the Send of a turn still waiting: in the past, within the parse wait. */
const keptSentAt = (sentAt: unknown, now = Date.now()): number | undefined =>
  typeof sentAt === "number" && Number.isFinite(sentAt) && sentAt <= now && now - sentAt <= MAX_WAIT_MS
    ? sentAt
    : undefined;

type StoredFile = { name: string; type: string; size: number; token: string };

export const savePendingTurn = <S>(conversationId: string, turn: PendingTurn<S>) => {
  const documentFiles: StoredFile[] = [];
  for (const file of turn.documentFiles) {
    const token = preparedToken(file);
    if (!token) return; // its bytes are only in this page
    documentFiles.push({ name: file.name, type: file.type, size: file.size, token });
  }
  try {
    sessionStorage.setItem(key(conversationId), JSON.stringify({ ...turn, documentFiles }));
  } catch {
    // No storage: a reload loses the question, as without this.
  }
};

export const clearPendingTurn = (conversationId: string) => {
  try {
    sessionStorage.removeItem(key(conversationId));
  } catch {
    // Nothing was saved.
  }
};

/** The question saved for *conversationId*, once. Its files stand for their drafts: no bytes. */
export const takePendingTurn = <S>(conversationId: string): PendingTurn<S> | undefined => {
  try {
    const raw = sessionStorage.getItem(key(conversationId));
    if (!raw) return undefined;
    clearPendingTurn(conversationId);
    const { documentFiles, sentAt, ...turn } = JSON.parse(raw);
    return {
      ...turn,
      sentAt: keptSentAt(sentAt),
      documentFiles: (documentFiles as StoredFile[]).map(({ name, type, size, token }) => {
        const file = new File([], name, { type });
        Object.defineProperty(file, "size", { value: size });
        rememberDraft(file, token);
        return file;
      }),
    };
  } catch {
    return undefined;
  }
};

/** After a reload, send the question this tab was holding once the conversation is *ready*. */
export const useResumePendingTurn = <S>(
  conversationId: string | undefined,
  ready: boolean,
  send: (turn: PendingTurn<S>) => void,
) => {
  useEffect(() => {
    if (!conversationId || !ready) return;
    const turn = takePendingTurn<S>(conversationId);
    if (turn) send(turn);
  }, [conversationId, ready, send]);
};
