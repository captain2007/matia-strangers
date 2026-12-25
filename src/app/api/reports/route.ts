import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { reportPostSchema } from "@/lib/validation";
import { broadcastRealtimeEvent, enforceRateLimit } from "@/lib/auth-helpers";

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

  // Server-enforced report rate limit: 5 per 10 minutes
  const rateCheck = await enforceRateLimit(user.id, "report", 5, 600);
  if (!rateCheck.allowed) {
    return NextResponse.json(
      { error: rateCheck.reason ?? "Too many reports submitted." },
      { status: 429 }
    );
  }

  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = reportPostSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid report data" }, { status: 400 });
  }

  const { data: room, error: roomError } = await supabase
    .from("chat_rooms")
    .select("id, user_a, user_b, status")
    .eq("id", parsed.data.roomId)
    .maybeSingle();

  if (roomError || !room) {
    return NextResponse.json({ error: "Room not found" }, { status: 404 });
  }

  if (room.user_a !== user.id && room.user_b !== user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const reportedId = room.user_a === user.id ? room.user_b : room.user_a;

  const { data: report, error: insertError } = await supabase
    .from("reports")
    .insert({
      room_id: parsed.data.roomId,
      reporter_id: user.id,
      reported_id: reportedId,
      reason: parsed.data.reason,
      details: parsed.data.details.trim(),
    })
    .select("id, room_id, reason, status, created_at")
    .single();

  if (insertError) {
    if (insertError.code === "23505") {
      return NextResponse.json(
        { error: "You have already reported this conversation." },
        { status: 409 }
      );
    }
    return NextResponse.json(
      { error: "Failed to submit report" },
      { status: 500 }
    );
  }

  // End the active room cleanly on report
  if (room.status === "active") {
    await supabase.rpc("leave_or_skip_room", {
      p_room_id: parsed.data.roomId,
      p_reason: "report",
    });

    await broadcastRealtimeEvent(`room:${parsed.data.roomId}`, "room_ended", {
      room_id: parsed.data.roomId,
      reason: "report",
      endedBy: user.id,
    });
  }

  return NextResponse.json({ ok: true, report }, { status: 201 });
}
