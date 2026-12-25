import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { blockUserSchema } from "@/lib/validation";
import { broadcastRealtimeEvent } from "@/lib/auth-helpers";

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

  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = blockUserSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  const { data, error } = await supabase.rpc("block_user", {
    p_room_id: parsed.data.roomId,
  });

  if (error) {
    return NextResponse.json({ error: "Failed to block user" }, { status: 500 });
  }

  const result = data as { ok: boolean; room_id?: string };
  if (result.ok) {
    await broadcastRealtimeEvent(`room:${parsed.data.roomId}`, "room_ended", {
      room_id: parsed.data.roomId,
      reason: "block",
      endedBy: user.id,
    });
  }

  return NextResponse.json(result);
}
