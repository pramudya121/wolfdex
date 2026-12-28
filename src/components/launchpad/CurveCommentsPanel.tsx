import { useState, type FormEvent } from "react";
import { MessageSquare, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useDexContext } from "@/context/DexContext";
import { timeAgo } from "@/lib/launchpad/activity";
import type { CurveDetail } from "@/lib/launchpad/chain";
import {
  MAX_COMMENT_LENGTH,
  normalizeCommentBody,
  type LaunchpadComment,
} from "@/lib/launchpad/community";
import { explorerAddressUrl, sameAddress, shortAddress } from "@/lib/launchpad/format";
import { Badge, Notice, primaryButtonClass, secondaryButtonClass } from "./ui";

interface CurveCommentsPanelProps {
  detail: CurveDetail;
  comments: LaunchpadComment[];
  isLoading: boolean;
  error: Error | undefined;
  onRefresh: () => void;
  onPost: (
    body: string,
    signer: { signMessage(message: string): Promise<string> },
    address: string,
  ) => Promise<LaunchpadComment>;
  onDelete: (
    commentId: string,
    signer: { signMessage(message: string): Promise<string> },
    address: string,
  ) => Promise<void>;
}

export default function CurveCommentsPanel({
  detail,
  comments,
  isLoading,
  error,
  onRefresh,
  onPost,
  onDelete,
}: CurveCommentsPanelProps) {
  const { wallet, setShowWalletModal } = useDexContext();
  const [draft, setDraft] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const remaining = MAX_COMMENT_LENGTH - draft.length;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    if (!wallet.address || !wallet.signer) {
      setShowWalletModal(true);
      return;
    }

    let cleanBody: string;
    try {
      cleanBody = normalizeCommentBody(draft);
    } catch (validationError) {
      toast.error(
        validationError instanceof Error ? validationError.message : "Write a valid comment.",
      );
      return;
    }

    setSubmitting(true);
    try {
      await onPost(cleanBody, wallet.signer, wallet.address);
      setDraft("");
      toast.success("Comment posted");
    } catch (postError) {
      toast.error(postError instanceof Error ? postError.message : "Could not post comment.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (commentId: string) => {
    if (!wallet.address || !wallet.signer || deletingId) return;
    setDeletingId(commentId);
    try {
      await onDelete(commentId, wallet.signer, wallet.address);
      toast.success("Comment deleted");
    } catch (deleteError) {
      toast.error(deleteError instanceof Error ? deleteError.message : "Could not delete comment.");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <form onSubmit={(event) => void handleSubmit(event)} className="space-y-2.5">
        <label
          htmlFor="curve-comment-input"
          className="block text-xs font-semibold text-foreground"
        >
          Join the discussion
        </label>
        <textarea
          id="curve-comment-input"
          rows={3}
          maxLength={MAX_COMMENT_LENGTH}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          disabled={submitting}
          placeholder={
            wallet.address
              ? `Share your thoughts on ${detail.symbol ?? "this token"}…`
              : "Connect your wallet to post a signed comment…"
          }
          className="w-full resize-y rounded-xl border border-wolf-border/40 bg-wolf-surface px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:border-wolf-pink/60 focus:outline-none disabled:opacity-50"
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] text-muted-foreground">
            {remaining} characters left · Requires a free wallet signature (no gas).
          </p>
          <button
            type="submit"
            disabled={submitting || (Boolean(wallet.address) && draft.trim().length === 0)}
            className={`${primaryButtonClass} !px-4 !py-2 !text-xs`}
          >
            {submitting ? "Posting…" : wallet.address ? "Post comment" : "Connect wallet"}
          </button>
        </div>
      </form>

      {error && (
        <Notice tone="error">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>Could not load comments right now.</span>
            <button type="button" onClick={onRefresh} className={secondaryButtonClass}>
              Retry
            </button>
          </div>
        </Notice>
      )}

      {isLoading && comments.length === 0 ? (
        <p className="text-sm text-muted-foreground" role="status">
          Loading comments…
        </p>
      ) : comments.length === 0 ? (
        <div className="rounded-xl border border-dashed border-wolf-border/40 bg-wolf-surface/30 px-4 py-8 text-center">
          <MessageSquare className="mx-auto mb-2 size-5 text-muted-foreground" aria-hidden="true" />
          <p className="text-sm font-medium text-foreground">No comments yet</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Be the first to share a note on {detail.symbol ?? "this token"}.
          </p>
        </div>
      ) : (
        <ol className="space-y-2.5" aria-label="Token comments">
          {comments.map((comment) => {
            const isCreator = sameAddress(comment.author_address, detail.creator);
            const isOwn = sameAddress(comment.author_address, wallet.address);
            const createdSeconds = Math.floor(Date.parse(comment.created_at) / 1_000);
            const timestampLabel = Number.isFinite(createdSeconds)
              ? timeAgo(createdSeconds)
              : "just now";
            return (
              <li
                key={comment.id}
                className="rounded-xl border border-wolf-border/30 bg-wolf-surface/40 px-3.5 py-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs">
                    <a
                      href={explorerAddressUrl(comment.author_address)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-mono font-semibold text-wolf-pink hover:underline"
                    >
                      {shortAddress(comment.author_address)}
                    </a>
                    {isCreator && <Badge tone="live">Creator</Badge>}
                    <time
                      dateTime={comment.created_at}
                      className="text-[11px] text-muted-foreground"
                    >
                      {timestampLabel}
                    </time>
                  </div>
                  {isOwn && (
                    <button
                      type="button"
                      disabled={deletingId === comment.id}
                      onClick={() => void handleDelete(comment.id)}
                      aria-label="Delete comment"
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-muted-foreground transition-colors hover:bg-wolf-red/15 hover:text-wolf-red disabled:opacity-50"
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                      {deletingId === comment.id ? "Deleting…" : "Delete"}
                    </button>
                  )}
                </div>
                <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground">
                  {comment.body}
                </p>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
