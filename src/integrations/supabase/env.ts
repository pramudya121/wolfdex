export interface SupabaseEnvSource {
  NEXT_PUBLIC_SUPABASE_URL?: string;
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?: string;
  NEXT_PUBLIC_SUPABASE_ANON_KEY?: string;
  SUPABASE_URL?: string;
  SUPABASE_PUBLISHABLE_KEY?: string;
  SUPABASE_ANON_KEY?: string;
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  VITE_SUPABASE_ANON_KEY?: string;
}

export type SupabaseEnvFamily = "NEXT_PUBLIC" | "SUPABASE" | "VITE";

export interface ResolvedSupabaseClientConfig {
  url: string;
  publishableKey: string;
  family: SupabaseEnvFamily;
}

export function cleanEnvValue(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function readPair(
  env: SupabaseEnvSource | undefined,
  family: SupabaseEnvFamily,
): ResolvedSupabaseClientConfig | undefined {
  if (!env) return undefined;

  if (family === "NEXT_PUBLIC") {
    const url = cleanEnvValue(env.NEXT_PUBLIC_SUPABASE_URL);
    const publishableKey =
      cleanEnvValue(env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) ||
      cleanEnvValue(env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
    return url && publishableKey ? { url, publishableKey, family } : undefined;
  }

  if (family === "SUPABASE") {
    const url = cleanEnvValue(env.SUPABASE_URL);
    const publishableKey =
      cleanEnvValue(env.SUPABASE_PUBLISHABLE_KEY) || cleanEnvValue(env.SUPABASE_ANON_KEY);
    return url && publishableKey ? { url, publishableKey, family } : undefined;
  }

  const url = cleanEnvValue(env.VITE_SUPABASE_URL);
  const publishableKey =
    cleanEnvValue(env.VITE_SUPABASE_PUBLISHABLE_KEY) || cleanEnvValue(env.VITE_SUPABASE_ANON_KEY);
  return url && publishableKey ? { url, publishableKey, family } : undefined;
}

const SERVER_FAMILY_ORDER: readonly SupabaseEnvFamily[] = ["NEXT_PUBLIC", "SUPABASE", "VITE"];
const CLIENT_FAMILY_ORDER: readonly SupabaseEnvFamily[] = ["NEXT_PUBLIC", "VITE"];

/**
 * Resolves a paired Supabase URL + publishable key from the same env prefix family
 * so runtime code never mixes a URL from one project with a key from another.
 *
 * When a runtime environment (`process.env`) is present (SSR / API routes), its
 * complete pair takes precedence over Vite's build-time `import.meta.env` values.
 */
export function resolveSupabaseClientConfig(
  buildEnv?: SupabaseEnvSource,
  runtimeEnv?: SupabaseEnvSource,
): ResolvedSupabaseClientConfig | undefined {
  for (const family of SERVER_FAMILY_ORDER) {
    const resolved = readPair(runtimeEnv, family);
    if (resolved) return resolved;
  }

  for (const family of CLIENT_FAMILY_ORDER) {
    const resolved = readPair(buildEnv, family);
    if (resolved) return resolved;
  }

  return undefined;
}

export function resolveSupabaseUrlFromEnv(
  env: SupabaseEnvSource | undefined,
): string | undefined {
  const paired = readPair(env, "NEXT_PUBLIC") || readPair(env, "SUPABASE") || readPair(env, "VITE");
  if (paired) return paired.url;

  return (
    cleanEnvValue(env?.NEXT_PUBLIC_SUPABASE_URL) ||
    cleanEnvValue(env?.SUPABASE_URL) ||
    cleanEnvValue(env?.VITE_SUPABASE_URL)
  );
}

export function resolveSupabasePublishableKeyFromEnv(
  env: SupabaseEnvSource | undefined,
): string | undefined {
  const paired = readPair(env, "NEXT_PUBLIC") || readPair(env, "SUPABASE") || readPair(env, "VITE");
  if (paired) return paired.publishableKey;

  return (
    cleanEnvValue(env?.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) ||
    cleanEnvValue(env?.NEXT_PUBLIC_SUPABASE_ANON_KEY) ||
    cleanEnvValue(env?.SUPABASE_PUBLISHABLE_KEY) ||
    cleanEnvValue(env?.SUPABASE_ANON_KEY) ||
    cleanEnvValue(env?.VITE_SUPABASE_PUBLISHABLE_KEY) ||
    cleanEnvValue(env?.VITE_SUPABASE_ANON_KEY)
  );
}
