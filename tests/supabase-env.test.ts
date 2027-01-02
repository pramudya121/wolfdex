import { describe, expect, it } from "bun:test";
import {
  resolveSupabaseClientConfig,
  resolveSupabasePublishableKeyFromEnv,
  resolveSupabaseUrlFromEnv,
} from "../src/integrations/supabase/env";

const CURRENT_URL = "https://caxbaprmsxboqqsklcpp.supabase.co";
const CURRENT_KEY = "sb_publishable_3SLSwZCy4lXKcCPmbdBvqQ_bYrOHxC7";
const STALE_URL = "https://rjtrfpxleksbohrxamsa.supabase.co";
const STALE_KEY = "sb_publishable_stale_key";

describe("supabase env resolution", () => {
  it("prefers runtime NEXT_PUBLIC_* pair over build-time VITE_* values during SSR", () => {
    const resolved = resolveSupabaseClientConfig(
      {
        VITE_SUPABASE_URL: STALE_URL,
        VITE_SUPABASE_PUBLISHABLE_KEY: STALE_KEY,
      },
      {
        NEXT_PUBLIC_SUPABASE_URL: CURRENT_URL,
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: CURRENT_KEY,
      },
    );

    expect(resolved).toEqual({
      url: CURRENT_URL,
      publishableKey: CURRENT_KEY,
      family: "NEXT_PUBLIC",
    });
  });

  it("never mixes a URL from one prefix family with a key from another", () => {
    const resolved = resolveSupabaseClientConfig(
      {
        VITE_SUPABASE_URL: CURRENT_URL,
        VITE_SUPABASE_PUBLISHABLE_KEY: CURRENT_KEY,
      },
      {
        // Incomplete NEXT_PUBLIC pair must be skipped instead of mixing with SUPABASE/VITE key
        NEXT_PUBLIC_SUPABASE_URL: STALE_URL,
      },
    );

    expect(resolved).toEqual({
      url: CURRENT_URL,
      publishableKey: CURRENT_KEY,
      family: "VITE",
    });
  });

  it("resolves paired SUPABASE_* variables on the server when NEXT_PUBLIC_* is absent", () => {
    const env = {
      SUPABASE_URL: CURRENT_URL,
      SUPABASE_PUBLISHABLE_KEY: CURRENT_KEY,
      NEXT_PUBLIC_SUPABASE_URL: STALE_URL,
    };

    expect(resolveSupabaseUrlFromEnv(env)).toBe(CURRENT_URL);
    expect(resolveSupabasePublishableKeyFromEnv(env)).toBe(CURRENT_KEY);
  });

  it("supports VITE_SUPABASE_PUBLISHABLE_KEY fallback on the server", () => {
    const env = {
      VITE_SUPABASE_URL: CURRENT_URL,
      VITE_SUPABASE_PUBLISHABLE_KEY: CURRENT_KEY,
    };

    expect(resolveSupabaseUrlFromEnv(env)).toBe(CURRENT_URL);
    expect(resolveSupabasePublishableKeyFromEnv(env)).toBe(CURRENT_KEY);
  });

  it("uses build-time NEXT_PUBLIC_* pair over VITE_* pair in the browser", () => {
    const resolved = resolveSupabaseClientConfig(
      {
        NEXT_PUBLIC_SUPABASE_URL: CURRENT_URL,
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: CURRENT_KEY,
        VITE_SUPABASE_URL: STALE_URL,
        VITE_SUPABASE_PUBLISHABLE_KEY: STALE_KEY,
      },
      undefined,
    );

    expect(resolved).toEqual({
      url: CURRENT_URL,
      publishableKey: CURRENT_KEY,
      family: "NEXT_PUBLIC",
    });
  });

  it("trims whitespace and ignores empty values", () => {
    const resolved = resolveSupabaseClientConfig(
      {
        NEXT_PUBLIC_SUPABASE_URL: "   ",
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "",
        VITE_SUPABASE_URL: `  ${CURRENT_URL}  `,
        VITE_SUPABASE_PUBLISHABLE_KEY: `  ${CURRENT_KEY}  `,
      },
      undefined,
    );

    expect(resolved).toEqual({
      url: CURRENT_URL,
      publishableKey: CURRENT_KEY,
      family: "VITE",
    });
  });

  it("falls back to legacy anon key within the same prefix family", () => {
    const resolved = resolveSupabaseClientConfig(
      undefined,
      {
        SUPABASE_URL: CURRENT_URL,
        SUPABASE_ANON_KEY: "legacy-anon-key",
      },
    );

    expect(resolved).toEqual({
      url: CURRENT_URL,
      publishableKey: "legacy-anon-key",
      family: "SUPABASE",
    });
  });

  it("returns undefined when no complete pair exists", () => {
    const resolved = resolveSupabaseClientConfig(
      { VITE_SUPABASE_URL: CURRENT_URL },
      { NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: CURRENT_KEY },
    );

    expect(resolved).toBeUndefined();
  });
});
