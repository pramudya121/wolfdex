/**
 * Resolves the server-side Supabase connection from the project environment.
 * Prefers paired NEXT_PUBLIC_*, then SUPABASE_*, then VITE_* variables so server
 * routes and the browser client always talk to the same project.
 */
import {
  cleanEnvValue,
  resolveSupabasePublishableKeyFromEnv,
  resolveSupabaseUrlFromEnv,
} from './env';

export function resolveSupabaseUrl(): string | undefined {
  return resolveSupabaseUrlFromEnv(process.env);
}

export function resolveSupabaseServiceKey(): string | undefined {
  return (
    cleanEnvValue(process.env.SUPABASE_SERVICE_ROLE_KEY) ||
    cleanEnvValue(process.env.SUPABASE_SECRET_KEY)
  );
}

export function resolveSupabasePublishableKey(): string | undefined {
  return resolveSupabasePublishableKeyFromEnv(process.env);
}
