import { type User } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";

export function isAdminUser(user: User | null | undefined): boolean {
  if (!user) return false;
  return user.app_metadata?.role === "admin";
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0]?.trim() || "unknown";
  }
  return request.headers.get("x-real-ip") || "unknown";
}

/**
 * Optional Cloudflare Turnstile verification.
 * Gracefully bypasses if TURNSTILE_SECRET_KEY is unset.
 */
export async function verifyTurnstileToken(
  token: string | undefined,
  remoteIp: string
): Promise<{ ok: boolean; error?: string }> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) {
    return { ok: true };
  }

  if (!token) {
    return { ok: false, error: "Verification challenge required." };
  }

  try {
    const formData = new FormData();
    formData.append("secret", secret);
    formData.append("response", token);
    if (remoteIp && remoteIp !== "unknown") {
      formData.append("remoteip", remoteIp);
    }

    const res = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      {
        method: "POST",
        body: formData,
      }
    );

    if (!res.ok) {
      return { ok: false, error: "Verification service unavailable." };
    }

    const data = (await res.json()) as { success?: boolean };
    if (!data.success) {
      return { ok: false, error: "Verification challenge failed." };
    }

    return { ok: true };
  } catch {
    return { ok: false, error: "Verification check failed." };
  }
}

export interface RateLimitCheckResult {
  allowed: boolean;
  retryAfterSeconds?: number;
  reason?: string;
}

/**
 * DB-backed sliding window rate limiter using service role.
 */
export async function enforceRateLimit(
  userId: string,
  action: string,
  maxCount: number,
  windowSeconds: number,
  fingerprint?: string
): Promise<RateLimitCheckResult> {
  const admin = createAdminClient();
  const windowStart = new Date(Date.now() - windowSeconds * 1000).toISOString();

  const { count, error } = await admin
    .from("rate_limits")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("action", action)
    .gte("created_at", windowStart);

  if (error) {
    // Fail open only on transient DB read issues to avoid breaking real chats
    return { allowed: true };
  }

  if ((count ?? 0) >= maxCount) {
    return {
      allowed: false,
      retryAfterSeconds: windowSeconds,
      reason: "Too many requests. Please slow down.",
    };
  }

  // Optional duplicate-spam check for messages (same text 3x in 10s)
  if (action === "message" && fingerprint) {
    const dupWindowStart = new Date(Date.now() - 10_000).toISOString();
    const { count: dupCount } = await admin
      .from("rate_limits")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("action", "message")
      .eq("fingerprint", fingerprint)
      .gte("created_at", dupWindowStart);

    if ((dupCount ?? 0) >= 2) {
      return {
        allowed: false,
        retryAfterSeconds: 10,
        reason: "Duplicate message detected. Please avoid spamming.",
      };
    }
  }

  await admin.from("rate_limits").insert({
    user_id: userId,
    action,
    fingerprint: fingerprint ?? null,
  });

  return { allowed: true };
}

/**
 * Broadcast a real-time event via Supabase Realtime REST Broadcast API
 * (zero persistent WebSocket overhead in serverless route handlers).
 */
export async function broadcastRealtimeEvent(
  topic: string,
  event: string,
  payload: Record<string, unknown>
): Promise<void> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return;

  try {
    await fetch(`${url}/realtime/v1/api/broadcast`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
      },
      body: JSON.stringify({
        messages: [
          {
            topic,
            event,
            payload,
          },
        ],
      }),
    });
  } catch {
    // Non-fatal: clients also have RPC polling / heartbeat fallback
  }
}
