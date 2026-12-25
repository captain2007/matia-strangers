import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { leaveRoomSchema } from "@/lib/validation";
import { broadcastRealtimeEvent } from "@/lib/auth-helpers";
import type { LeaveRoomResult } from "@/types/database";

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

  // Support both standard JSON fetch and navigator.sendBeacon blobs
  let body: unknown = {};
  try {
    const rawText = await request.text();
    body = rawText ? JSON.parse(rawText) : {};
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = leaveRoomSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  const { data, error } = await supabase.rpc("leave_or_skip_room", {
    p_room_id: parsed.data.roomId,
    p_reason: parsed.data.reason,
  });

  if (error) {
    return NextResponse.json({ error: "Failed to leave room" }, { status: 500 });
  }

  const result = data as LeaveRoomResult;
  if (result.ok) {
    await broadcastRealtimeEvent(`room:${parsed.data.roomId}`, "room_ended", {
      room_id: parsed.data.roomId,
      reason: parsed.data.reason,
      endedBy: user.id,
    });
  }

  return NextResponse.json(result);
}
