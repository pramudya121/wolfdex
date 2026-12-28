import { useCallback, useEffect } from "react";
import { ethers } from "ethers";
import useSWR from "swr";
import { CHAIN_CONFIG } from "@/config/contracts";
import { supabase } from "@/integrations/supabase/client";
import {
  launchpadCommentCreateResource,
  launchpadCommentDeleteResource,
  normalizeCommentBody,
  type LaunchpadComment,
} from "@/lib/launchpad/community";
import { createWalletAuthorization } from "@/lib/walletAuthorization";

const CHAIN_ID = CHAIN_CONFIG.chainId;

async function fetchComments(tokenAddress: string): Promise<LaunchpadComment[]> {
  const response = await fetch(
    `/api/public/launchpad-comments?token=${encodeURIComponent(tokenAddress)}&limit=100`,
  );
  const payload = (await response.json().catch(() => ({}))) as {
    comments?: LaunchpadComment[];
    error?: string;
  };
  if (!response.ok) {
    throw new Error(payload.error || "Could not load comments.");
  }
  return payload.comments ?? [];
}

export function useLaunchpadComments(tokenAddress?: string | null) {
  const validToken =
    tokenAddress && ethers.utils.isAddress(tokenAddress)
      ? ethers.utils.getAddress(tokenAddress)
      : null;

  const query = useSWR<LaunchpadComment[]>(
    validToken ? ["launchpad:comments", CHAIN_ID, validToken.toLowerCase()] : null,
    () => fetchComments(validToken as string),
    { revalidateOnFocus: true, refreshInterval: 30_000 },
  );
  const refresh = query.mutate;

  useEffect(() => {
    if (!validToken) return;
    const tokenLower = validToken.toLowerCase();
    const channel = supabase
      .channel(
        `launchpad-comments:${CHAIN_ID}:${tokenLower}:${Math.random().toString(36).slice(2)}`,
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "launchpad_token_comments",
          filter: `token_address=eq.${tokenLower}`,
        },
        () => void refresh(),
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [validToken, refresh]);

  const postComment = useCallback(
    async (
      rawBody: string,
      signer: { signMessage(message: string): Promise<string> },
      authorAddress: string,
    ): Promise<LaunchpadComment> => {
      if (!validToken) throw new Error("Token address is unavailable.");
      const cleanBody = normalizeCommentBody(rawBody);
      const authorization = await createWalletAuthorization(
        signer,
        authorAddress,
        "launchpad-comment",
        window.location.origin,
        launchpadCommentCreateResource(CHAIN_ID, validToken, cleanBody),
      );
      const response = await fetch("/api/public/launchpad-comments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token: validToken,
          body: cleanBody,
          authorization,
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        comment?: LaunchpadComment;
        error?: string;
      };
      if (!response.ok || !payload.comment) {
        throw new Error(payload.error || "Could not post comment.");
      }
      const created = payload.comment;
      void refresh(
        (current) => [created, ...(current ?? []).filter((item) => item.id !== created.id)],
        { revalidate: false },
      );
      return created;
    },
    [validToken, refresh],
  );

  const deleteComment = useCallback(
    async (
      commentId: string,
      signer: { signMessage(message: string): Promise<string> },
      authorAddress: string,
    ): Promise<void> => {
      const authorization = await createWalletAuthorization(
        signer,
        authorAddress,
        "launchpad-comment",
        window.location.origin,
        launchpadCommentDeleteResource(CHAIN_ID, commentId),
      );
      const response = await fetch("/api/public/launchpad-comments", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: commentId, authorization }),
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        throw new Error(payload.error || "Could not delete comment.");
      }
      void refresh((current) => (current ?? []).filter((item) => item.id !== commentId), {
        revalidate: false,
      });
    },
    [refresh],
  );

  return {
    comments: query.data ?? [],
    isLoading: query.isLoading,
    error: query.error as Error | undefined,
    refresh,
    postComment,
    deleteComment,
  };
}
