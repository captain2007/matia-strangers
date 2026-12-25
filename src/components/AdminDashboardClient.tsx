"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Ban,
  CheckCircle2,
  Eye,
  LogOut,
  RefreshCw,
  ShieldCheck,
  X,
  XCircle,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { createClient } from "@/lib/supabase/client";
import type { AdminAuditLogRow, ReportStatus } from "@/types/database";

interface EnrichedReport {
  id: string;
  room_id: string;
  reporter_id: string;
  reported_id: string;
  reason: string;
  details: string;
  status: ReportStatus;
  created_at: string;
  resolved_at: string | null;
  reporter_alias: string;
  reported_alias: string;
  reported_is_banned: boolean;
  reported_banned_until: string | null;
}

interface BannedUserRow {
  user_id: string;
  display_alias: string;
  is_banned: boolean;
  banned_until: string | null;
  last_seen_at: string;
}

interface OverviewResponse {
  metrics: {
    activeSessions: number;
    activeRooms: number;
    queuedUsers: number;
    openReports: number;
  };
  reports: EnrichedReport[];
  bannedUsers: BannedUserRow[];
  auditLogs: AdminAuditLogRow[];
}

interface TranscriptMessage {
  id: string;
  sender_id: string;
  sender_alias: string;
  is_reported_user: boolean;
  content: string;
  created_at: string;
}

export function AdminDashboardClient() {
  const router = useRouter();
  const [data, setData] = React.useState<OverviewResponse | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [filter, setFilter] = React.useState<"open" | "all">("open");

  const [transcriptOpen, setTranscriptOpen] = React.useState(false);
  const [transcriptLoading, setTranscriptLoading] = React.useState(false);
  const [transcriptMessages, setTranscriptMessages] = React.useState<TranscriptMessage[]>([]);
  const [transcriptTitle, setTranscriptTitle] = React.useState<string>("");

  const loadOverview = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/overview", { cache: "no-store" });
      if (res.status === 403 || res.status === 401) {
        router.replace("/admin/login");
        return;
      }
      if (!res.ok) {
        setError("Failed to load moderation overview.");
        setLoading(false);
        return;
      }
      const json = (await res.json()) as OverviewResponse;
      setData(json);
    } catch {
      setError("Network error while loading overview.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  React.useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleSignOut = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.replace("/admin/login");
  };

  const handleReportStatus = async (
    reportId: string,
    status: "resolved" | "dismissed"
  ) => {
    setBusyId(reportId);
    try {
      const res = await fetch(`/api/admin/reports/${reportId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (res.ok) {
        await loadOverview();
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleBanAction = async (
    userId: string,
    action: "ban_temp" | "ban_perm" | "unban",
    durationMinutes = 60
  ) => {
    setBusyId(userId);
    try {
      const res = await fetch("/api/admin/bans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId,
          action,
          durationMinutes,
          reason: `Admin action: ${action}`,
        }),
      });
      if (res.ok) {
        await loadOverview();
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleInspectTranscript = async (report: EnrichedReport) => {
    setTranscriptTitle(`${report.reported_alias} · ${report.reason}`);
    setTranscriptMessages([]);
    setTranscriptOpen(true);
    setTranscriptLoading(true);
    try {
      const res = await fetch(`/api/admin/reports/${report.id}/transcript`, {
        cache: "no-store",
      });
      if (res.ok) {
        const json = (await res.json()) as { messages: TranscriptMessage[] };
        setTranscriptMessages(json.messages ?? []);
      }
    } finally {
      setTranscriptLoading(false);
    }
  };

  const visibleReports =
    data?.reports.filter((r) => (filter === "open" ? r.status === "open" : true)) ?? [];

  return (
    <div className="min-h-dvh bg-canvas text-ink">
      <header className="sticky top-0 z-20 border-b border-line bg-surface/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <Link href="/">
              <BrandLogo size="sm" />
            </Link>
            <span className="hidden rounded-full border border-line bg-surface-elevated px-2.5 py-0.5 text-[11px] font-medium text-ink-muted sm:inline-flex items-center gap-1">
              <ShieldCheck className="h-3 w-3 text-accent" />
              Moderation
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadOverview()}
              disabled={loading}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-xs font-medium text-ink-muted hover:bg-surface-elevated hover:text-ink"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <ThemeToggle />
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-xs font-medium text-ink-muted hover:bg-surface-elevated hover:text-ink"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        {error && (
          <p className="rounded-2xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">
            {error}
          </p>
        )}

        {/* Live Metrics */}
        <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            { label: "Active Sessions (60s)", value: data?.metrics.activeSessions ?? "—" },
            { label: "Active Rooms", value: data?.metrics.activeRooms ?? "—" },
            { label: "Queued Users", value: data?.metrics.queuedUsers ?? "—" },
            { label: "Open Reports", value: data?.metrics.openReports ?? "—" },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-2xl border border-line bg-surface p-4"
            >
              <p className="text-xs font-medium text-ink-muted">{stat.label}</p>
              <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-ink">
                {stat.value}
              </p>
            </div>
          ))}
        </section>

        {/* Reports Queue */}
        <section className="rounded-2xl border border-line bg-surface">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3.5 sm:px-5">
            <div>
              <h2 className="text-sm font-semibold text-ink">Reports Queue</h2>
              <p className="text-xs text-ink-muted">
                Transcript inspection is strictly limited to reported rooms and audited.
              </p>
            </div>
            <div className="inline-flex rounded-full border border-line bg-canvas p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setFilter("open")}
                className={`rounded-full px-3 py-1 font-medium transition-colors ${
                  filter === "open"
                    ? "bg-ink text-canvas"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                Open
              </button>
              <button
                type="button"
                onClick={() => setFilter("all")}
                className={`rounded-full px-3 py-1 font-medium transition-colors ${
                  filter === "all"
                    ? "bg-ink text-canvas"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                All
              </button>
            </div>
          </div>

          <div className="divide-y divide-line">
            {visibleReports.length === 0 ? (
              <p className="px-5 py-10 text-center text-sm text-ink-subtle">
                {loading ? "Loading reports..." : "No reports matching this filter."}
              </p>
            ) : (
              visibleReports.map((report) => (
                <div
                  key={report.id}
                  className="flex flex-col gap-3 px-4 py-4 sm:px-5 lg:flex-row lg:items-center lg:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-danger/10 px-2.5 py-0.5 text-[11px] font-medium text-danger">
                        {report.reason}
                      </span>
                      <span className="rounded-full border border-line bg-surface-elevated px-2 py-0.5 text-[11px] text-ink-muted">
                        {report.status}
                      </span>
                      {report.reported_is_banned && (
                        <span className="rounded-full bg-warn/15 px-2 py-0.5 text-[11px] font-medium text-warn">
                          {report.reported_banned_until ? "Temp banned" : "Perm banned"}
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-ink">
                      <span className="font-medium">{report.reported_alias}</span>{" "}
                      <span className="text-ink-subtle">reported by</span>{" "}
                      <span className="font-medium">{report.reporter_alias}</span>
                    </p>
                    {report.details && (
                      <p className="text-xs text-ink-muted">{report.details}</p>
                    )}
                    <p className="font-mono text-[11px] text-ink-subtle">
                      {new Date(report.created_at).toLocaleString()}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleInspectTranscript(report)}
                      className="inline-flex items-center gap-1 rounded-xl border border-line bg-canvas px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-surface-elevated"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Transcript
                    </button>

                    {report.status === "open" && (
                      <>
                        <button
                          type="button"
                          disabled={busyId === report.id}
                          onClick={() => void handleReportStatus(report.id, "resolved")}
                          className="inline-flex items-center gap-1 rounded-xl bg-ok/15 px-2.5 py-1.5 text-xs font-medium text-ok hover:bg-ok/25"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Resolve
                        </button>
                        <button
                          type="button"
                          disabled={busyId === report.id}
                          onClick={() => void handleReportStatus(report.id, "dismissed")}
                          className="inline-flex items-center gap-1 rounded-xl border border-line px-2.5 py-1.5 text-xs font-medium text-ink-muted hover:bg-surface-elevated hover:text-ink"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Dismiss
                        </button>
                      </>
                    )}

                    {!report.reported_is_banned ? (
                      <>
                        <button
                          type="button"
                          disabled={busyId === report.reported_id}
                          onClick={() =>
                            void handleBanAction(report.reported_id, "ban_temp", 60)
                          }
                          className="inline-flex items-center gap-1 rounded-xl bg-warn/15 px-2.5 py-1.5 text-xs font-medium text-warn hover:bg-warn/25"
                        >
                          <Ban className="h-3.5 w-3.5" />
                          1h Ban
                        </button>
                        <button
                          type="button"
                          disabled={busyId === report.reported_id}
                          onClick={() =>
                            void handleBanAction(report.reported_id, "ban_perm")
                          }
                          className="inline-flex items-center gap-1 rounded-xl bg-danger/15 px-2.5 py-1.5 text-xs font-medium text-danger hover:bg-danger/25"
                        >
                          <Ban className="h-3.5 w-3.5" />
                          Perm Ban
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={busyId === report.reported_id}
                        onClick={() =>
                          void handleBanAction(report.reported_id, "unban")
                        }
                        className="inline-flex items-center gap-1 rounded-xl border border-line px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-surface-elevated"
                      >
                        Unban
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Active Bans & Recent Audit Log */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section className="rounded-2xl border border-line bg-surface">
            <div className="border-b border-line px-4 py-3.5 sm:px-5">
              <h2 className="text-sm font-semibold text-ink">Suspended Sessions</h2>
            </div>
            <div className="divide-y divide-line">
              {(data?.bannedUsers ?? []).length === 0 ? (
                <p className="px-5 py-8 text-center text-xs text-ink-subtle">
                  No currently banned sessions.
                </p>
              ) : (
                data?.bannedUsers.map((u) => (
                  <div
                    key={u.user_id}
                    className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5"
                  >
                    <div>
                      <p className="text-sm font-medium text-ink">{u.display_alias}</p>
                      <p className="font-mono text-[11px] text-ink-subtle">
                        {u.banned_until
                          ? `Until ${new Date(u.banned_until).toLocaleString()}`
                          : "Permanent ban"}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busyId === u.user_id}
                      onClick={() => void handleBanAction(u.user_id, "unban")}
                      className="rounded-xl border border-line px-2.5 py-1 text-xs font-medium text-ink hover:bg-surface-elevated"
                    >
                      Unban
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-line bg-surface">
            <div className="border-b border-line px-4 py-3.5 sm:px-5">
              <h2 className="text-sm font-semibold text-ink">Moderation Audit Log</h2>
            </div>
            <div className="max-h-72 divide-y divide-line overflow-y-auto">
              {(data?.auditLogs ?? []).length === 0 ? (
                <p className="px-5 py-8 text-center text-xs text-ink-subtle">
                  No moderation actions recorded yet.
                </p>
              ) : (
                data?.auditLogs.map((log) => (
                  <div key={log.id} className="px-4 py-2.5 sm:px-5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono font-medium text-ink">{log.action}</span>
                      <span className="font-mono text-[10px] text-ink-subtle">
                        {new Date(log.created_at).toLocaleString()}
                      </span>
                    </div>
                    <p className="mt-0.5 font-mono text-[11px] text-ink-muted">
                      {log.target_type} · {log.target_id.slice(0, 8)}…
                    </p>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      </main>

      {/* Reported Room Transcript Modal */}
      {transcriptOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
          onClick={() => setTranscriptOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[80vh] w-full max-w-lg flex-col rounded-2xl border border-line bg-surface shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
              <div>
                <h3 className="text-sm font-semibold text-ink">Reported Transcript</h3>
                <p className="text-xs text-ink-muted">{transcriptTitle}</p>
              </div>
              <button
                type="button"
                onClick={() => setTranscriptOpen(false)}
                className="rounded-lg p-1 text-ink-subtle hover:bg-surface-elevated hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-2.5 overflow-y-auto px-5 py-4">
              {transcriptLoading ? (
                <p className="py-8 text-center text-xs text-ink-subtle">
                  Loading transcript...
                </p>
              ) : transcriptMessages.length === 0 ? (
                <p className="py-8 text-center text-xs text-ink-subtle">
                  No messages in this room.
                </p>
              ) : (
                transcriptMessages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`rounded-xl border px-3 py-2 text-xs ${
                      msg.is_reported_user
                        ? "border-danger/30 bg-danger/5"
                        : "border-line bg-canvas"
                    }`}
                  >
                    <div className="mb-1 flex items-center justify-between gap-2 text-[10px]">
                      <span className="font-semibold text-ink">
                        {msg.sender_alias}{" "}
                        {msg.is_reported_user ? "(Reported)" : ""}
                      </span>
                      <span className="font-mono text-ink-subtle">
                        {new Date(msg.created_at).toLocaleTimeString()}
                      </span>
                    </div>
                    <p className="whitespace-pre-wrap break-words text-ink">
                      {msg.content}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
