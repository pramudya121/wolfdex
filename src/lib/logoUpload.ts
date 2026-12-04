import { supabase } from '@/integrations/supabase/client';
import type { WalletAuthorization, WalletAuthorizationPurpose } from '@/lib/walletAuthorization';

export async function uploadSignedLogo(
  file: File,
  authorization: WalletAuthorization,
  purpose: Extract<WalletAuthorizationPurpose, 'token-logo-upload' | 'ecosystem-dapp'>,
): Promise<string> {
  const form = new FormData();
  form.append('file', file);
  form.append('authorization', JSON.stringify(authorization));
  form.append('purpose', purpose);

  const response = await fetch('/api/public/token-logo', { method: 'POST', body: form });
  const result = await response.json().catch(() => ({})) as { error?: string; path?: string };
  if (!response.ok || !result.path) {
    throw new Error(result.error || 'Logo upload was rejected. Please retry.');
  }

  const expectedPrefix = `${authorization.address.toLowerCase()}/`;
  if (!result.path.startsWith(expectedPrefix)) throw new Error('The uploaded logo path did not match the signing wallet.');
  const { data } = supabase.storage.from('token-logos').getPublicUrl(result.path);
  if (!data.publicUrl) throw new Error('Could not resolve the public logo URL.');
  return data.publicUrl;
}