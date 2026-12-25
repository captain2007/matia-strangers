import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { broadcastRealtimeEvent, isAdminUser } from "@/lib/auth-helpers";
import { adminBanPostSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || !isAdminUser(user)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = adminBanPostSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  const admin = createAdminClient();
  const { userId, action, durationMinutes, reason } = parsed.data;

  const isBanned = action !== "unban";
  const bannedUntil =
    action === "ban_temp"
      ? new Date(Date.now() + durationMinutes * 60_000).toISOString()
      : null;

  const { error: updateError } = await admin
    .from("user_sessions")
    .update({
      is_banned: isBanned,
      banned_until: bannedUntil,
    })
    .eq("user_id", userId);

  if (updateError) {
    return NextResponse.json(
      { error: "Failed to update ban status" },
      { status: 500 }
    );
  }

  // If banning, remove from queue and terminate any active rooms immediately
  if (isBanned) {
    await admin.from("match_queue").delete().eq("user_id", userId);

    const { data: activeRooms } = await admin
      .from("chat_rooms")
      .select("id")
      .eq("status", "active")
      .or(`user_a.eq.${userId},user_b.eq.${userId}`);

    if (activeRooms && activeRooms.length > 0) {
      const roomIds = activeRooms.map((r) => r.id);
      await admin
        .from("chat_rooms")
        .update({
          status: "ended",
          ended_by: user.id,
          end_reason: "admin",
          ended_at: new Date().toISOString(),
        })
        .in("id", roomIds);

      await Promise.all(
        roomIds.map((roomId) =>
          broadcastRealtimeEvent(`room:${roomId}`, "room_ended", {
            room_id: roomId,
            reason: "admin",
            endedBy: user.id,
          })
        )
      );
    }
  }

  await admin.from("admin_audit_logs").insert({
    admin_id: user.id,
    action,
    target_type: "user_session",
    target_id: userId,
    metadata: {
      durationMinutes: action === "ban_temp" ? durationMinutes : null,
      bannedUntil,
      reason,
    },
  });

  return NextResponse.json({
    ok: true,
    userId,
    is_banned: isBanned,
    banned_until: bannedUntil,
  });
}
