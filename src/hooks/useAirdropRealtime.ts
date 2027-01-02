import { useEffect, useState } from "react";
import { mutate } from "swr";
import { supabase } from "@/integrations/supabase/client";
import { AIRDROP_LEADERBOARD_KEY } from "@/hooks/useAirdropLeaderboard";
import { NFT_POINTS_KEY } from "@/hooks/useNftPoints";
import { OG_PASSPORT_STATUS_KEY } from "@/hooks/useOgPassportStatus";

/**
 * Subscribes to the Supabase `airdrop_point_events` feed. Every verified claim
 * or OG Passport holder insert appends a row (via database trigger), so all
 * connected wallets see leaderboard and boost changes without refreshing.
 */
export function useAirdropRealtime(enabled = true) {
  const [live, setLive] = useState(false);

  useEffect(() => {
    if (!enabled) {
      setLive(false);
      return;
    }

    let channel: ReturnType<typeof supabase.channel> | null = null;
    try {
      // Unique channel per mount avoids StrictMode/hot-reload reuse of a torn-down channel.
      channel = supabase.channel(`airdrop_points_live_${Math.random().toString(36).slice(2)}`);
      channel
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "airdrop_point_events" },
          () => {
            void mutate(
              (key) =>
                Array.isArray(key) &&
                (key[0] === AIRDROP_LEADERBOARD_KEY ||
                  key[0] === OG_PASSPORT_STATUS_KEY ||
                  key[0] === NFT_POINTS_KEY),
            );
          },
        )
        .subscribe((status) => setLive(status === "SUBSCRIBED"));
    } catch {
      // Realtime can be unavailable when the client env points to another project.
      setLive(false);
    }

    return () => {
      setLive(false);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [enabled]);

  return { live };
}
