import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faFileLines, faFilePdf, faXmark, faCircleCheck, faSpinner, faCircleExclamation } from "@fortawesome/free-solid-svg-icons";
import { canSubmitDraft, draftLabel, type DraftStatus } from "@/utilities/draftStatus";

type StagedDocumentsProps = {
  files: File[];
  statuses?: Map<File, DraftStatus>;
  onRemove: (file: File) => void;
  onRetry?: (file: File) => void;
  disabled?: boolean;
};

export const StagedDocuments = ({
  files,
  statuses,
  onRemove,
  onRetry,
  disabled,
}: StagedDocumentsProps) => {
  if (!files.length) return null;
  const processing = files.flatMap((file) => {
    const state = statuses?.get(file);
    return state && canSubmitDraft(state) && state.stage !== "ready" ? [{ file, state }] : [];
  });
  const canSend = !disabled && files.every((file) => canSubmitDraft(statuses?.get(file)));
  return (
    <div data-testid="staged-documents" className="flex flex-wrap items-center gap-2 px-4 md:px-8 pt-3">
      {files.map((file) => {
        const status = statuses?.get(file);
        const uploaded = status && canSubmitDraft(status);
        const failed = status?.stage === "failed";
        return (
          <div
            key={`${file.name}-${file.size}-${file.lastModified}`}
            data-testid="staged-document"
            data-stage={status?.stage}
            aria-busy={status?.stage === "upload"}
            className="flex min-w-0 max-w-full items-center gap-2.5 rounded-xl border border-primary-400 bg-primary-800/40 px-3 py-2 text-xs text-natural-100"
          >
            <FontAwesomeIcon
              icon={file.name.toLowerCase().endsWith(".pdf") ? faFilePdf : faFileLines}
              className="size-4 flex-none text-primary-300"
            />
            <div className="min-w-0">
              <div className="max-w-64 truncate font-medium text-sm text-natural-50" title={file.name}>
                {file.name}
              </div>
              {status && (
                <div role="status" aria-live="polite" aria-atomic="true" className="mt-0.5 flex items-center gap-1.5 leading-4">
                  <FontAwesomeIcon
                    icon={uploaded ? faCircleCheck : failed ? faCircleExclamation : faSpinner}
                    className={uploaded ? "text-success-200" : failed ? "text-danger-400" : "motion-safe:animate-spin"}
                  />
                  <span data-testid="draft-status" className="tabular-nums">
                    {uploaded && status.stage !== "ready" ? "Uploaded" : draftLabel(status)}
                  </span>
                </div>
              )}
            </div>
            {failed && onRetry && (
              <button type="button" onClick={() => onRetry(file)} disabled={disabled}
                className="flex-none cursor-pointer underline underline-offset-2" aria-label={`Retry ${file.name}`}>
                Retry
              </button>
            )}
            <button type="button" data-testid="staged-document-remove" aria-label={`Remove ${file.name}`}
              disabled={disabled} onClick={() => onRemove(file)}
              className="ml-1 flex h-6 w-6 flex-none items-center justify-center rounded-full border border-primary-400 bg-primary-600 text-natural-50 hover:bg-primary-500 cursor-pointer disabled:opacity-50">
              <FontAwesomeIcon icon={faXmark} className="h-3 w-3" />
            </button>
          </div>
        );
      })}
      {processing.length > 0 && (
        <div className="min-w-0 basis-full space-y-1 pb-1 text-xs leading-4 text-natural-100">
          {processing.map(({ file, state }) => (
            <div
              key={`${file.name}-${file.size}`}
              role="status"
              data-testid="parser-progress"
              className="flex items-center gap-2 tabular-nums"
            >
              <FontAwesomeIcon icon={faSpinner} className="flex-none motion-safe:animate-spin" />
              <span className="min-w-0 [overflow-wrap:anywhere]">
                {draftLabel(state)}
                {files.length > 1 && <span className="text-natural-200">{" \u00b7 "}{file.name}</span>}
              </span>
            </div>
          ))}
          {canSend && (
            <p data-testid="draft-send-hint" className="text-natural-200">
              You can send now. EVE will answer when {files.length === 1 ? "the file is" : "all files are"} ready.
            </p>
          )}
        </div>
      )}
    </div>
  );
};
