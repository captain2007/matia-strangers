export type RoomStatus = "active" | "ended";
export type RoomEndReason = "skip" | "disconnect" | "block" | "report" | "admin";
export type ReportStatus = "open" | "resolved" | "dismissed";

export const REPORT_REASONS = [
  "Harassment",
  "Spam / Bot",
  "Inappropriate Content",
  "Underage Safety",
  "Other",
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number];

export interface AvatarInfo {
  seed: string;
  color: string;
}

export interface UserSessionRow {
  user_id: string;
  display_alias: string;
  avatar_seed: string;
  avatar_color: string;
  interests: string[];
  is_banned: boolean;
  banned_until: string | null;
  last_seen_at: string;
  created_at: string;
}

export interface MatchQueueRow {
  user_id: string;
  interests: string[];
  joined_at: string;
  last_heartbeat: string;
}

export interface ChatRoomRow {
  id: string;
  user_a: string;
  user_b: string;
  status: RoomStatus;
  ended_by: string | null;
  end_reason: RoomEndReason | null;
  shared_interests: string[];
  created_at: string;
  ended_at: string | null;
}

export interface MessageRow {
  id: string;
  room_id: string;
  sender_id: string;
  content: string;
  created_at: string;
}

export interface ReportRow {
  id: string;
  room_id: string;
  reporter_id: string;
  reported_id: string;
  reason: ReportReason;
  details: string;
  status: ReportStatus;
  created_at: string;
  resolved_at: string | null;
  resolved_by: string | null;
}

export interface AdminAuditLogRow {
  id: string;
  admin_id: string;
  action: string;
  target_type: string;
  target_id: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export type JoinQueueResult =
  | {
      status: "matched";
      room_id: string;
      partner_id: string;
      partner_alias: string;
      partner_avatar: AvatarInfo;
      shared_interests: string[];
    }
  | { status: "waiting" }
  | { status: "banned" }
  | { status: "missing_profile" }
  | { status: "unauthorized" };

export interface LeaveRoomResult {
  ok: boolean;
  room_id?: string;
  partner_id?: string;
  reason?: RoomEndReason;
  error?: string;
}

export interface HeartbeatResult {
  ok: boolean;
  room_status?: "active" | "ended" | null;
  end_reason?: RoomEndReason | null;
  ended_by?: string | null;
  error?: string;
}

export interface BroadcastMessagePayload {
  id: string;
  room_id: string;
  sender_id: string;
  content: string;
  created_at: string;
}

export interface BroadcastRoomEndedPayload {
  room_id: string;
  reason: RoomEndReason;
  endedBy: string;
}

export interface BroadcastTypingPayload {
  userId: string;
  isTyping: boolean;
}
