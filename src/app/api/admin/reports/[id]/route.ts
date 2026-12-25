import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAdminUser } from "@/lib/auth-helpers";
import { adminReportPatchSchema, uuidSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = adminReportPatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: updated, error } = await admin
    .from("reports")
    .update({
      status: parsed.data.status,
      resolved_at: new Date().toISOString(),
      resolved_by: user.id,
    })
    .eq("id", reportIdParsed.data)
    .select("id, room_id, reported_id, status, resolved_at")
    .single();

  if (error || !updated) {
    return NextResponse.json({ error: "Report not found" }, { status: 404 });
  }

  await admin.from("admin_audit_logs").insert({
    admin_id: user.id,
    action: `report_${parsed.data.status}`,
    target_type: "report",
    target_id: updated.id,
    metadata: {
      room_id: updated.room_id,
      reported_id: updated.reported_id,
      note: parsed.data.note ?? "",
    },
  });

  return NextResponse.json({ ok: true, report: updated });
}
