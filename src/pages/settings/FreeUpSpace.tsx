import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { FIELD_ERROR_CLASS } from "@/components/profile/fieldError";
import { Button } from "@/components/ui/Button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/Dialog";
import { Skeleton } from "@/components/ui/Skeleton";
import { useDeleteConversations } from "@/services/useDeleteConversations";
import {
  useConversationStorage,
  type ConversationStorageItem,
} from "@/services/useStorageUsage";
import { formatApiDate } from "@/utilities/dayjs";
import { formatBytes } from "@/utilities/formatBytes";

const CHECKBOX_CLASS =
  "size-4 shrink-0 cursor-pointer accent-(--color-focus) outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed";

const conversations = (count: number) =>
  count === 1 ? "1 conversation" : `${count} conversations`;

const totalBytes = (items: ConversationStorageItem[]) =>
  items.reduce((sum, item) => sum + item.size_bytes, 0);

/**
 * The conversations that hold files, largest first, with a checkbox each. The action says how
 * much space the selection frees before the user commits, and the dialog names what goes.
 */
export const FreeUpSpace = () => {
  const { data, isLoading, isError, refetch } = useConversationStorage();
  const { mutate, isPending, done } = useDeleteConversations();
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  // What the open dialog is about. Kept while it closes, so the text does not change on the way out.
  const [confirming, setConfirming] = useState<ConversationStorageItem[]>([]);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [failedCount, setFailedCount] = useState(0);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const deletedRef = useRef(false);

  const items = data?.conversations ?? [];
  // Read from the list, so a row that a refetch dropped is not counted or deleted.
  const selected = items.filter((item) => selectedIds.has(item.id));
  const allSelected = items.length > 0 && selected.length === items.length;

  const toggle = (id: string) => {
    const next = new Set(selectedIds);
    if (!next.delete(id)) next.add(id);
    setSelectedIds(next);
  };

  const confirmDelete = () => {
    setFailedCount(0);
    mutate(
      confirming.map((item) => item.id),
      {
        onSuccess: ({ deleted, failed }) => {
          deletedRef.current = deleted.length > 0;
          setSelectedIds(new Set(failed));
          setFailedCount(failed.length);
          setConfirmOpen(false);
          if (deleted.length > 0) {
            toast.success(`${conversations(deleted.length)} deleted`);
          }
        },
      }
    );
  };

  let body;
  if (isLoading) {
    body = <Skeleton className="h-[120px] w-full" />;
  } else if (isError || !data) {
    body = (
      <div className="flex flex-wrap items-center gap-3">
        <p role="alert" className={FIELD_ERROR_CLASS}>
          Could not list your conversations.
        </p>
        <Button
          variant="outline"
          size="md"
          data-testid="settings-free-space-retry"
          onClick={() => void refetch()}
        >
          Try again
        </Button>
      </div>
    );
  } else if (items.length === 0) {
    body = (
      <p data-testid="settings-free-space-empty" className="text-sm text-natural-200">
        No conversation holds files, so deleting one would not free space.
      </p>
    );
  } else {
    body = (
      <>
        <div className="flex min-h-10 flex-wrap items-center justify-between gap-3">
          <label className="flex cursor-pointer items-center gap-3 pl-3 text-sm text-natural-50">
            <input
              type="checkbox"
              data-testid="settings-free-space-all"
              className={CHECKBOX_CLASS}
              checked={allSelected}
              disabled={isPending}
              ref={(node) => {
                if (node) node.indeterminate = selected.length > 0 && !allSelected;
              }}
              onChange={() =>
                setSelectedIds(allSelected ? new Set() : new Set(items.map((item) => item.id)))
              }
            />
            Select all
          </label>
          <Button
            type="button"
            variant="destructive"
            size="md"
            data-testid="settings-free-space-delete"
            disabled={selected.length === 0 || isPending}
            onClick={() => {
              setConfirming(selected);
              setConfirmOpen(true);
            }}
          >
            {selected.length === 0
              ? "Delete selected"
              : `Delete ${selected.length}, free ${formatBytes(totalBytes(selected))}`}
          </Button>
        </div>

        <ul
          aria-label="Conversations by size"
          className="mt-3 flex max-h-[420px] flex-col gap-2 overflow-y-auto"
        >
          {items.map((item) => {
            const name = item.name || "Untitled conversation";
            const created = formatApiDate(item.created_at);
            return (
              <li
                key={item.id}
                data-testid={`settings-free-space-row-${item.id}`}
                className="flex items-center gap-3 rounded-md border border-primary-400/40 p-3"
              >
                <input
                  type="checkbox"
                  aria-label={`Select ${name}, ${formatBytes(item.size_bytes)}`}
                  className={CHECKBOX_CLASS}
                  checked={selectedIds.has(item.id)}
                  disabled={isPending}
                  onChange={() => toggle(item.id)}
                />
                <div className="min-w-0 flex-1">
                  <Link
                    to={`/chat/${item.id}`}
                    className="block truncate font-medium text-natural-50 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-focus"
                  >
                    {name}
                  </Link>
                  {created && <p className="text-sm text-natural-200">Created {created}</p>}
                </div>
                <span className="shrink-0 text-md font-bold text-natural-50">
                  {formatBytes(item.size_bytes)}
                </span>
              </li>
            );
          })}
        </ul>
        {data.total_count > items.length && (
          <p className="mt-3 text-sm text-natural-200">
            Showing the {items.length} largest of {conversations(data.total_count)} with files.
          </p>
        )}
      </>
    );
  }

  return (
    <div
      data-testid="settings-free-space"
      className="mt-6 border-t border-primary-400 pt-4 in-data-[theme=light]:border-primary-400/40"
    >
      <h3
        ref={headingRef}
        tabIndex={-1}
        className="text-md font-bold text-natural-50 outline-none"
      >
        Free up space
      </h3>
      <p className="mt-1 mb-4 text-sm text-natural-200">
        {data && data.total_count > 0
          ? `${conversations(data.total_count)} with files, ${formatBytes(data.total_bytes)} in total, largest first. Delete the ones you no longer need.`
          : "Deleting a conversation also deletes its files."}
      </p>
      {failedCount > 0 && !isPending && (
        <p
          role="alert"
          data-testid="settings-free-space-failed"
          className={`${FIELD_ERROR_CLASS} mb-3`}
        >
          {conversations(failedCount)} could not be deleted. Try again.
        </p>
      )}
      {body}

      <Dialog
        open={confirmOpen}
        onOpenChange={(open) => {
          // The requests go on after a close, so the dialog stays until they end.
          if (!isPending) setConfirmOpen(open);
        }}
      >
        <DialogContent
          data-testid="settings-free-space-dialog"
          showCloseButton={!isPending}
          onCloseAutoFocus={(event) => {
            // The deleted rows are gone and the button is disabled: focus goes to the heading.
            if (!deletedRef.current) return;
            deletedRef.current = false;
            event.preventDefault();
            headingRef.current?.focus();
          }}
        >
          <DialogHeader>
            <DialogTitle className="leading-snug">
              {confirming.length === 1
                ? `Delete "${confirming[0].name || "Untitled conversation"}"?`
                : `Delete ${conversations(confirming.length)}?`}
            </DialogTitle>
          </DialogHeader>
          <DialogDescription>
            This frees up to {formatBytes(totalBytes(confirming))}. The messages and files are
            deleted for good. This cannot be undone.
          </DialogDescription>
          {confirming.length > 1 && (
            <ul className="max-h-40 overflow-y-auto text-sm text-natural-50">
              {confirming.map((item) => (
                <li key={item.id} className="flex justify-between gap-3 py-0.5">
                  <span className="truncate">{item.name || "Untitled conversation"}</span>
                  <span className="shrink-0 text-natural-200">{formatBytes(item.size_bytes)}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="flex justify-end gap-2">
            <Button
              variant="ghost"
              size="md"
              data-testid="settings-free-space-cancel"
              disabled={isPending}
              onClick={() => setConfirmOpen(false)}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="md"
              data-testid="settings-free-space-confirm"
              disabled={isPending}
              onClick={confirmDelete}
            >
              {isPending
                ? `Deleting ${Math.min(done + 1, confirming.length)} of ${confirming.length}...`
                : `Delete ${conversations(confirming.length)}`}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};
