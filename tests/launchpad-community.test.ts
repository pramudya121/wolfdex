import { describe, expect, it } from "bun:test";
import { ethers } from "ethers";
import {
  isSameOriginRequest,
  isValidUuid,
  launchpadCommentCreateResource,
  launchpadCommentDeleteResource,
  MAX_COMMENT_LENGTH,
  normalizeCommentBody,
  WATCHLIST_RESOURCE,
} from "../src/lib/launchpad/community";
import {
  createWalletAuthorization,
  verifyWalletAuthorization,
} from "../src/lib/walletAuthorization";

describe("launchpad community helpers", () => {
  const origin = "https://wolfdex.example";
  const tokenAddress = "0x1111111111111111111111111111111111111111";
  const commentId = "123e4567-e89b-12d3-a456-426614174000";

  it("normalizes valid comment bodies and rejects invalid input", () => {
    expect(normalizeCommentBody("  Hello\r\nworld!  ")).toBe("Hello\nworld!");
    expect(() => normalizeCommentBody("")).toThrow();
    expect(() => normalizeCommentBody("   \n\t  ")).toThrow();
    expect(() => normalizeCommentBody("a".repeat(MAX_COMMENT_LENGTH + 1))).toThrow();
    expect(() => normalizeCommentBody("bad\u0000text")).toThrow();
  });

  it("validates comment UUIDs strictly", () => {
    expect(isValidUuid(commentId)).toBe(true);
    expect(isValidUuid(commentId.toUpperCase())).toBe(true);
    expect(isValidUuid("not-a-uuid")).toBe(false);
    expect(isValidUuid(null)).toBe(false);
  });

  it("builds deterministic comment signing resources", () => {
    const first = launchpadCommentCreateResource(42, tokenAddress, "gm");
    const second = launchpadCommentCreateResource(
      42,
      tokenAddress.toUpperCase().replace("0X", "0x"),
      "gm",
    );
    const changed = launchpadCommentCreateResource(42, tokenAddress, "gn");

    expect(first).toBe(second);
    expect(first).not.toBe(changed);
    expect(launchpadCommentDeleteResource(42, commentId)).toBe(
      `delete:42:${commentId.toLowerCase()}`,
    );
  });

  it("enforces strict same-origin checks", () => {
    expect(
      isSameOriginRequest(
        new Request(`${origin}/api/public/launchpad-comments`, {
          method: "POST",
          headers: { origin },
        }),
      ),
    ).toBe(true);
    expect(
      isSameOriginRequest(
        new Request(`${origin}/api/public/launchpad-comments`, {
          method: "POST",
          headers: { origin: "https://evil.example" },
        }),
      ),
    ).toBe(false);
    expect(
      isSameOriginRequest(
        new Request(`${origin}/api/public/launchpad-comments`, { method: "POST" }),
      ),
    ).toBe(false);
  });

  it("verifies signed watchlist and comment wallet authorizations and rejects tampering", async () => {
    const wallet = ethers.Wallet.createRandom();
    const now = Date.now();

    const watchlistAuth = await createWalletAuthorization(
      wallet,
      wallet.address,
      "launchpad-watchlist",
      origin,
      WATCHLIST_RESOURCE,
      now,
    );
    expect(
      verifyWalletAuthorization(
        watchlistAuth,
        "launchpad-watchlist",
        origin,
        WATCHLIST_RESOURCE,
        now,
      ),
    ).toBe(wallet.address);
    expect(
      verifyWalletAuthorization(
        watchlistAuth,
        "launchpad-watchlist",
        "https://other.example",
        WATCHLIST_RESOURCE,
        now,
      ),
    ).toBeNull();
    expect(
      verifyWalletAuthorization(
        watchlistAuth,
        "launchpad-watchlist",
        origin,
        WATCHLIST_RESOURCE,
        watchlistAuth.expiresAt + 1,
      ),
    ).toBeNull();

    const resource = launchpadCommentCreateResource(42, tokenAddress, "Ship it!");
    const commentAuth = await createWalletAuthorization(
      wallet,
      wallet.address,
      "launchpad-comment",
      origin,
      resource,
      now,
    );
    expect(verifyWalletAuthorization(commentAuth, "launchpad-comment", origin, resource, now)).toBe(
      wallet.address,
    );
    expect(
      verifyWalletAuthorization(
        commentAuth,
        "launchpad-comment",
        origin,
        launchpadCommentCreateResource(42, tokenAddress, "Tampered!"),
        now,
      ),
    ).toBeNull();
  });
});
