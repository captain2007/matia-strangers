import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { generateIdentityFromSeed } from "@/lib/aliases";
import { normalizeInterests } from "@/lib/interests";
import { sessionPostSchema } from "@/lib/validation";
import { getClientIp, verifyTurnstileToken } from "@/lib/auth-helpers";

export const dynamic = "force-dynamic";

export async function GET() {
  const supabase = createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: session, error } = await supabase
    .from("user_sessions")
    .select(
      "user_id, display_alias, avatar_seed, avatar_color, interests, is_banned, banned_until, last_seen_at, created_at"
    )
    .eq("user_id", user.id)
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: "Failed to load session" }, { status: 500 });
  }

  return NextResponse.json({ session });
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

  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const parsed = sessionPostSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request payload", issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  // Optional Cloudflare Turnstile verification (bypassed when secret is unset)
  const ip = getClientIp(request);
  const turnstile = await verifyTurnstileToken(parsed.data.turnstileToken, ip);
  if (!turnstile.ok) {
    return NextResponse.json({ error: turnstile.error }, { status: 403 });
  }

  const normalizedInterests = parsed.data.interests
    ? normalizeInterests(parsed.data.interests)
    : undefined;

  const { data: existing } = await supabase
    .from("user_sessions")
    .select(
      "user_id, display_alias, avatar_seed, avatar_color, interests, is_banned, banned_until, last_seen_at, created_at"
    )
    .eq("user_id", user.id)
    .maybeSingle();

  if (!existing) {
    const identity = generateIdentityFromSeed(user.id);
    const { data: created, error: insertError } = await supabase
      .from("user_sessions")
      .insert({
        user_id: user.id,
        display_alias: identity.display_alias,
        avatar_seed: identity.avatar_seed,
        avatar_color: identity.avatar_color,
        interests: normalizedInterests ?? [],
        last_seen_at: new Date().toISOString(),
      })
      .select(
        "user_id, display_alias, avatar_seed, avatar_color, interests, is_banned, banned_until, last_seen_at, created_at"
      )
      .single();

    if (insertError) {
      return NextResponse.json(
        { error: "Failed to initialize profile" },
        { status: 500 }
      );
    }

    return NextResponse.json({ session: created });
  }

  const updates: Record<string, unknown> = {
    last_seen_at: new Date().toISOString(),
  };

  if (normalizedInterests !== undefined) {
    updates.interests = normalizedInterests;
  }

  if (parsed.data.regenerateAlias) {
    const identity = generateIdentityFromSeed(`${user.id}:${Date.now()}`);
    updates.display_alias = identity.display_alias;
    updates.avatar_seed = identity.avatar_seed;
    updates.avatar_color = identity.avatar_color;
  }

  const { data: updated, error: updateError } = await supabase
    .from("user_sessions")
    .update(updates)
    .eq("user_id", user.id)
    .select(
      "user_id, display_alias, avatar_seed, avatar_color, interests, is_banned, banned_until, last_seen_at, created_at"
    )
    .single();

  if (updateError) {
    return NextResponse.json(
      { error: "Failed to update session" },
      { status: 500 }
    );
  }

  return NextResponse.json({ session: updated });
}
