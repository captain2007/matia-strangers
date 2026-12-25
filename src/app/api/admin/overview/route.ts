import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAdminUser } from "@/lib/auth-helpers";

export const dynamic = "force-dynamic";

export async function GET() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!isAdminUser(user)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const admin = createAdminClient();
  const activeCutoff = new Date(Date.now() - 60_000).toISOString();

  const [
    activeSessionsRes,
    activeRoomsRes,
    queuedUsersRes,
    openReportsRes,
    recentReportsRes,
    bannedSessionsRes,
    auditLogsRes,
  ] = await Promise.all([
    admin
      .from("user_sessions")
      .select("user_id", { count: "exact", head: true })
      .gte("last_seen_at", activeCutoff),
    admin
      .from("chat_rooms")
      .select("id", { count: "exact", head: true })
      .eq("status", "active"),
    admin
      .from("match_queue")
      .select("user_id", { count: "exact", head: true }),
    admin
      .from("reports")
      .select("id", { count: "exact", head: true })
      .eq("status", "open"),
    admin
      .from("reports")
      .select(
        "id, room_id, reporter_id, reported_id, reason, details, status, created_at, resolved_at, resolved_by"
      )
      .order("created_at", { ascending: false })
      .limit(100),
    admin
      .from("user_sessions")
      .select("user_id, display_alias, is_banned, banned_until, last_seen_at")
      .eq("is_banned", true)
      .order("last_seen_at", { ascending: false })
      .limit(50),
    admin
      .from("admin_audit_logs")
      .select("id, admin_id, action, target_type, target_id, metadata, created_at")
      .order("created_at", { ascending: false })
      .limit(50),
  ]);

  // Resolve aliases for reported/reporter users cleanly
  const reports = recentReportsRes.data ?? [];
  const userIds = Array.from(
    new Set(reports.flatMap((r) => [r.reporter_id, r.reported_id]))
  );

  let aliasMap: Record<
    string,
    { display_alias: string; is_banned: boolean; banned_until: string | null }
  > = {};

  if (userIds.length > 0) {
    const { data: sessions } = await admin
      .from("user_sessions")
      .select("user_id, display_alias, is_banned, banned_until")
      .in("user_id", userIds);

    if (sessions) {
      aliasMap = Object.fromEntries(
        sessions.map((s) => [
          s.user_id,
          {
            display_alias: s.display_alias,
            is_banned: s.is_banned,
            banned_until: s.banned_until,
          },
        ])
      );
    }
  }

  return NextResponse.json({
    metrics: {
      activeSessions: activeSessionsRes.count ?? 0,
      activeRooms: activeRoomsRes.count ?? 0,
      queuedUsers: queuedUsersRes.count ?? 0,
      openReports: openReportsRes.count ?? 0,
    },
    reports: reports.map((r) => ({
      ...r,
      reporter_alias: aliasMap[r.reporter_id]?.display_alias ?? "Unknown",
      reported_alias: aliasMap[r.reported_id]?.display_alias ?? "Unknown",
      reported_is_banned: aliasMap[r.reported_id]?.is_banned ?? false,
      reported_banned_until: aliasMap[r.reported_id]?.banned_until ?? null,
    })),
    bannedUsers: bannedSessionsRes.data ?? [],
    auditLogs: auditLogsRes.data ?? [],
  });
}
