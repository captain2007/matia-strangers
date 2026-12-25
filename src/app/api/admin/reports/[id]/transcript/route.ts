import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAdminUser } from "@/lib/auth-helpers";
import { uuidSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

/**
 * Inspect chat transcript ONLY for reported rooms.
 * Every inspection is recorded in admin_audit_logs.
 */
export async function GET(
  _request: Request,
  context: { params: { id: string } }
) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || !isAdminUser(user)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const reportIdParsed = uuidSchema.safeParse(context.params.id);
  if (!reportIdParsed.success) {
    return NextResponse.json({ error: "Invalid report ID" }, { status: 400 });
  }

  const admin = createAdminClient();

  // Verify the report exists first — ensures transcript inspection is strictly scoped to reported rooms
  const { data: report, error: reportError } = await admin
    .from("reports")
    .select("id, room_id, reporter_id, reported_id, reason, details, created_at")
    .eq("id", reportIdParsed.data)
    .maybeSingle();

  if (reportError || !report) {
    return NextResponse.json(
      { error: "Reported room not found" },
      { status: 404 }
    );
  }

  const [{ data: messages, error: msgError }, { data: sessions }] =
    await Promise.all([
      admin
        .from("messages")
        .select("id, sender_id, content, created_at")
        .eq("room_id", report.room_id)
        .order("created_at", { ascending: true })
        .limit(500),
      admin
        .from("user_sessions")
        .select("user_id, display_alias")
        .in("user_id", [report.reporter_id, report.reported_id]),
    ]);

  if (msgError) {
    return NextResponse.json(
      { error: "Failed to load transcript" },
      { status: 500 }
    );
  }

  const aliasMap = Object.fromEntries(
    (sessions ?? []).map((s) => [s.user_id, s.display_alias])
  );

  // Audit every transcript access
  await admin.from("admin_audit_logs").insert({
    admin_id: user.id,
    action: "inspect_transcript",
    target_type: "report",
    target_id: report.id,
    metadata: { room_id: report.room_id },
  });

  return NextResponse.json({
    report,
    participants: {
      reporter: {
        user_id: report.reporter_id,
        alias: aliasMap[report.reporter_id] ?? "Reporter",
      },
      reported: {
        user_id: report.reported_id,
        alias: aliasMap[report.reported_id] ?? "Reported User",
      },
    },
    messages: (messages ?? []).map((m) => ({
      ...m,
      sender_alias: aliasMap[m.sender_id] ?? "Unknown",
      is_reported_user: m.sender_id === report.reported_id,
    })),
  });
}
