import { createHash } from "crypto";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { moderateMessage } from "@/lib/moderation";
import { messagePostSchema, uuidSchema } from "@/lib/validation";
import { broadcastRealtimeEvent, enforceRateLimit } from "@/lib/auth-helpers";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const supabase = createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const roomIdParsed = uuidSchema.safeParse(searchParams.get("roomId"));
  if (!roomIdParsed.success) {
    return NextResponse.json({ error: "Invalid roomId" }, { status: 400 });
  }

  const { data: messages, error } = await supabase
    .from("messages")
    .select("id, room_id, sender_id, content, created_at")
    .eq("room_id", roomIdParsed.data)
    .order("created_at", { ascending: true })
    .limit(200);

  if (error) {
    return NextResponse.json({ error: "Failed to load messages" }, { status: 500 });
  }

  return NextResponse.json({ messages: messages ?? [] });
}

export async function POST(request: Request) {
  const supabase = createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = messagePostSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid message payload" },
      { status: 400 }
    );
  }

  const moderation = moderateMessage(parsed.data.content);
  if (!moderation.allowed) {
    return NextResponse.json(
      { error: moderation.reason ?? "Message blocked." },
      { status: 422 }
    );
  }

  // Verify membership and active room status
  const { data: room, error: roomError } = await supabase
    .from("chat_rooms")
    .select("id, status, user_a, user_b")
    .eq("id", parsed.data.roomId)
    .maybeSingle();

  if (roomError || !room) {
    return NextResponse.json({ error: "Room not found" }, { status: 404 });
  }

  if (room.user_a !== user.id && room.user_b !== user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (room.status !== "active") {
    return NextResponse.json(
      { error: "This chat has ended." },
      { status: 409 }
    );
  }

  // Check ban status
  const { data: session } = await supabase
    .from("user_sessions")
    .select("is_banned, banned_until")
    .eq("user_id", user.id)
    .maybeSingle();

  const isBanned =
    session?.is_banned === true &&
    (!session.banned_until || new Date(session.banned_until).getTime() > Date.now());

  if (isBanned) {
    return NextResponse.json(
      { error: "Your session is currently suspended." },
      { status: 403 }
    );
  }

  // Server-enforced rate limit: 10 messages / 5 seconds + duplicate spam check (3x in 10s)
  const fingerprint = createHash("sha256")
    .update(moderation.sanitizedContent.toLowerCase())
    .digest("hex")
    .slice(0, 16);

  const rateCheck = await enforceRateLimit(
    user.id,
    "message",
    10,
    5,
    fingerprint
  );

  if (!rateCheck.allowed) {
    return NextResponse.json(
      { error: rateCheck.reason ?? "Rate limit exceeded." },
      { status: 429 }
    );
  }

  const { data: inserted, error: insertError } = await supabase
    .from("messages")
    .insert({
      room_id: parsed.data.roomId,
      sender_id: user.id,
      content: moderation.sanitizedContent,
    })
    .select("id, room_id, sender_id, content, created_at")
    .single();

  if (insertError || !inserted) {
    return NextResponse.json(
      { error: "Failed to save message" },
      { status: 500 }
    );
  }

  // Broadcast to private room channel
  await broadcastRealtimeEvent(`room:${parsed.data.roomId}`, "message", {
    id: inserted.id,
    room_id: inserted.room_id,
    sender_id: inserted.sender_id,
    content: inserted.content,
    created_at: inserted.created_at,
  });

  return NextResponse.json({ message: inserted }, { status: 201 });
}
