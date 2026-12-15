export type DraftStatus = {
  stage: "upload" | "queued" | "inspect" | "extract" | "index" | "export" | "layout" | "ready" | "failed";
  done?: number;
  total?: number;
  parse_seconds?: number | null;
  message?: string;
};

export function draftLabel(state: DraftStatus): string {
  const { stage, done = 0, total = 0 } = state;
  const pages = total > 1 ? ` \u00b7 ${done} of ${total} pages` : "";
  switch (stage) {
    case "upload": return `Uploading ${done}%`;
    case "queued": return "Waiting for the document parser";
    case "inspect": return "Inspecting PDF metadata and text content";
    case "extract":
      return done === 0
        ? "Inspecting PDF metadata and text content"
        : done === total
          ? "Finalizing parsed pages" + pages
          : "Extracting text, tables and images" + pages;
    case "index": return "Indexing document text";
    case "export": return "Preparing document files";
    case "layout": return "Building page layout" + pages;
    case "ready": return total ? `Parsing completed \u00b7 ${total} ${total === 1 ? "page" : "pages"}` : "Ready";
    case "failed": return state.message || "Processing failed.";
  }
}

export const canSubmitDraft = (status?: DraftStatus) =>
  !!status && status.stage !== "upload" && status.stage !== "failed";
