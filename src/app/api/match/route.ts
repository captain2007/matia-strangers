import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { normalizeInterests } from "@/lib/interests";
import { matchPostSchema } from "@/lib/validation";
import { broadcastRealtimeEvent, enforceRateLimit } from "@/lib/auth-helpers";
import type { JoinQueueResult } from "@/types/database";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const supabase = createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Server-enforced rematch/skip rate limit: 12 per minute
  const rateCheck = await enforceRateLimit(user.id, "match_join", 12, 60);
  if (!rateCheck.allowed) {
    return NextResponse.json(
      { error: rateCheck.reason ?? "Too many match requests." },
      { status: 429 }
    );
  }

  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const parsed = matchPostSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid match request" },
      { status: 400 }
    );
  }

  const interests = normalizeInterests(parsed.data.interests ?? []);

  const { data, error } = await supabase.rpc("join_queue_and_match", {
    p_interests: interests,
    p_allow_fallback: parsed.data.allowFallback,
  });

  if (error) {
    return NextResponse.json(
      { error: "Matching service error" },
      { status: 500 }
    );
  }

  const result = data as JoinQueueResult;

  if (result.status === "banned") {
    return NextResponse.json(
      { status: "banned", error: "Your session is currently suspended." },
      { status: 403 }
    );
  }

  if (result.status === "missing_profile") {
    return NextResponse.json(
      { status: "missing_profile", error: "Session profile not initialized." },
      { status: 409 }
    );
  }

  // Instant Broadcast wakeup for matched partner (backed by partner's 3s RPC poll)
  if (result.status === "matched" && result.partner_id) {
    const { data: callerSession } = await supabase
      .from("user_sessions")
      .select("display_alias, avatar_seed, avatar_color")
      .eq("user_id", user.id)
      .maybeSingle();

    await broadcastRealtimeEvent(`user:${result.partner_id}`, "matched", {
      room_id: result.room_id,
      partner_id: user.id,
      partner_alias: callerSession?.display_alias ?? "Stranger",
      partner_avatar: {
        seed: callerSession?.avatar_seed ?? "slate-0",
        color: callerSession?.avatar_color ?? "#64748B",
      },
      shared_interests: result.shared_interests,
    });
  }

  return NextResponse.json(result);
}

export async function DELETE() {
  const supabase = createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await supabase.from("match_queue").delete().eq("user_id", user.id);
  return NextResponse.json({ ok: true });
}
