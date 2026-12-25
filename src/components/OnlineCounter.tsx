"use client";

import * as React from "react";
import { createClient } from "@/lib/supabase/client";

interface OnlineCounterProps {
  compact?: boolean;
}

/**
 * Throttled Supabase Realtime Presence counter on lobby:online.
 * Updates DOM count at most once every 3 seconds to stay free-tier friendly.
 */
export function OnlineCounter({ compact = false }: OnlineCounterProps) {
  const [count, setCount] = React.useState<number | null>(null);
  const lastUpdateRef = React.useRef<number>(0);
  const pendingTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(() => {
    let isMounted = true;
    const supabase = createClient();

    const presenceKey =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `visitor-${Math.random().toString(36).slice(2, 10)}`;

    const channel = supabase.channel("lobby:online", {
      config: {
        presence: { key: presenceKey },
      },
    });

    const flushCount = () => {
      if (!isMounted) return;
      const state = channel.presenceState();
      const online = Object.keys(state).length;
      setCount(online);
      lastUpdateRef.current = Date.now();
    };

    const scheduleFlush = () => {
      const elapsed = Date.now() - lastUpdateRef.current;
      if (elapsed >= 3000) {
        flushCount();
        return;
      }
      if (pendingTimerRef.current) return;
      pendingTimerRef.current = setTimeout(() => {
        pendingTimerRef.current = null;
        flushCount();
      }, 3000 - elapsed);
    };

    channel
      .on("presence", { event: "sync" }, scheduleFlush)
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          await channel.track({ online_at: new Date().toISOString() });
          flushCount();
        }
      });

    return () => {
      isMounted = false;
      if (pendingTimerRef.current) {
        clearTimeout(pendingTimerRef.current);
      }
      void supabase.removeChannel(channel);
    };
  }, []);

  return (
    <div
      className={`inline-flex items-center gap-2 rounded-full border border-line bg-surface/80 backdrop-blur-sm ${
        compact ? "px-2.5 py-1 text-xs" : "px-3.5 py-1.5 text-xs sm:text-sm"
      } text-ink-muted`}
      aria-live="polite"
    >
      <span className="relative flex h-2 w-2">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-ok opacity-75" />
        <span className="relative inline-flex h-2 w-2 rounded-full bg-ok" />
      </span>
      <span className="font-mono tabular-nums text-ink font-medium">
        {count === null ? "—" : count.toLocaleString()}
      </span>
      <span>{count === 1 ? "online now" : "online now"}</span>
    </div>
  );
}
