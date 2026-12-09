import { describe, expect, it } from "vitest";
import {
  parseDraftNewConversation,
  serializeDraftNewConversation,
} from "./draftNewConversation";

// A new chat stores its question and the documents already uploaded to it
// while the conversation opens. One request per file gives one job per file;
// a draft stored by the previous version carries a single jobId (or null).
const doc = (id: string) => ({
  id,
  url: `/conversations/c1/documents/${id}/file`,
  filename: `${id}.pdf`,
  content_type: "application/pdf",
});

describe("a new chat's draft with sent documents", () => {
  it("keeps one job per file through a round trip", () => {
    const sentDocuments = {
      documents: [doc("d1"), doc("d2")],
      jobs: [
        { jobId: "j1", documentIds: ["d1"] },
        { jobId: "j2", documentIds: ["d2"] },
      ],
      skipped: [],
    };
    const raw = serializeDraftNewConversation({ input: "summarise", sentDocuments });
    expect(parseDraftNewConversation(raw).sentDocuments).toEqual(sentDocuments);
  });

  it("reads an older draft's single jobId as one job for all its documents", () => {
    const raw = JSON.stringify({
      input: "summarise",
      sentDocuments: { documents: [doc("d1"), doc("d2")], jobId: "j1" },
    });
    expect(parseDraftNewConversation(raw).sentDocuments).toEqual({
      documents: [doc("d1"), doc("d2")],
      jobs: [{ jobId: "j1", documentIds: ["d1", "d2"] }],
      skipped: [],
    });
  });

  it("reads an older draft with jobId null (parsed during the upload) as nothing to wait for", () => {
    const raw = JSON.stringify({
      input: "summarise",
      sentDocuments: { documents: [doc("d1")], jobId: null },
    });
    expect(parseDraftNewConversation(raw).sentDocuments).toEqual({
      documents: [doc("d1")],
      jobs: [],
      skipped: [],
    });
  });

  it("drops a malformed sentDocuments and keeps the question", () => {
    const raw = JSON.stringify({ input: "summarise", sentDocuments: { jobs: "j1" } });
    expect(parseDraftNewConversation(raw)).toEqual({
      input: "summarise",
      attachments: undefined,
      sentDocuments: undefined,
    });
  });
});
