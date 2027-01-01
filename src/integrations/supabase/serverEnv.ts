/**
 * Resolves the server-side Supabase connection from the project environment.
 * Prefers the NEXT_PUBLIC_* names that the connected Supabase integration injects,
 * so server routes and the browser client always talk to the same project.
 */

function clean(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

export function resolveSupabaseUrl(): string | undefined {
  return (
    clean(process.env.NEXT_PUBLIC_SUPABASE_URL) ||
    clean(process.env.SUPABASE_URL) ||
    clean(process.env.VITE_SUPABASE_URL)
  );
}

export function resolveSupabaseServiceKey(): string | undefined {
  return clean(process.env.SUPABASE_SERVICE_ROLE_KEY) || clean(process.env.SUPABASE_SECRET_KEY);
}

export function resolveSupabasePublishableKey(): string | undefined {
  return (
    clean(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) ||
    clean(process.env.SUPABASE_PUBLISHABLE_KEY) ||
    clean(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) ||
    clean(process.env.SUPABASE_ANON_KEY)
  );
}
