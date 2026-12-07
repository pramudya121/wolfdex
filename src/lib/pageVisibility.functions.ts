import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { ethers } from 'ethers';
import { DEX_PAGE_PATHS, PAGE_MANAGER_ADDRESS, buildPageVisibilityMessage } from '@/lib/pageVisibility';
import { readAggregatorOwner } from '@/lib/adminRouters.functions';

const writeSchema = z.object({
  pageKey: z
    .string()
    .refine(key => (DEX_PAGE_PATHS as readonly string[]).includes(key), 'Unknown page'),
  hidden: z.boolean(),
  timestamp: z.number().int(),
  signature: z.string().trim().regex(/^0x[0-9a-fA-F]{130}$/, 'Invalid signature'),
});

export type SetPageVisibilityInput = z.input<typeof writeSchema>;

/** Public read: keys of pages currently hidden from visitors. */
export const listHiddenPages = createServerFn({ method: 'GET' }).handler(async () => {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const { data, error } = await supabaseAdmin
    .from('page_visibility')
    .select('page_key')
    .eq('is_hidden', true);
  if (error) throw new Error(error.message);
  return (data ?? []).map(row => row.page_key);
});

/** Signed write: only the aggregator owner or the page manager wallet may change visibility. */
export const setPageVisibility = createServerFn({ method: 'POST' })
  .inputValidator((input: SetPageVisibilityInput) => writeSchema.parse(input))
  .handler(async ({ data }) => {
    if (Math.abs(Date.now() - data.timestamp) > 10 * 60 * 1000) {
      throw new Error('Signature expired — please sign again');
    }
    let signer: string;
    try {
      signer = ethers.utils
        .verifyMessage(buildPageVisibilityMessage(data.pageKey, data.hidden, data.timestamp), data.signature)
        .toLowerCase();
    } catch {
      throw new Error('Invalid signature');
    }
    const owner = await readAggregatorOwner();
    if (signer !== owner && signer !== PAGE_MANAGER_ADDRESS) {
      throw new Error('This wallet cannot manage page visibility');
    }

    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { error } = await supabaseAdmin
      .from('page_visibility')
      .upsert(
        {
          page_key: data.pageKey,
          is_hidden: data.hidden,
          updated_by: signer,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'page_key' },
      );
    if (error) throw new Error(error.message);
    return { ok: true as const, pageKey: data.pageKey, hidden: data.hidden };
  });
