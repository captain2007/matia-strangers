import { z } from "zod";
import { REPORT_REASONS } from "@/types/database";
import { MAX_INTERESTS, MAX_INTEREST_LENGTH } from "@/lib/interests";
import { MAX_MESSAGE_LENGTH } from "@/lib/moderation";

export const uuidSchema = z.string().uuid();

export const interestsSchema = z
  .array(z.string().max(MAX_INTEREST_LENGTH * 2))
  .max(MAX_INTERESTS * 2)
  .default([]);

export const sessionPostSchema = z.object({
  interests: interestsSchema.optional(),
  turnstileToken: z.string().max(2048).optional(),
  regenerateAlias: z.boolean().optional(),
});

export const matchPostSchema = z.object({
  interests: interestsSchema.optional(),
  allowFallback: z.boolean().optional().default(false),
});

export const messagePostSchema = z.object({
  roomId: uuidSchema,
  content: z.string().min(1).max(MAX_MESSAGE_LENGTH),
});

export const leaveRoomSchema = z.object({
  roomId: uuidSchema,
  reason: z.enum(["skip", "disconnect", "block", "report"]).optional().default("skip"),
});

export const blockUserSchema = z.object({
  roomId: uuidSchema,
});

export const heartbeatSchema = z.object({
  roomId: uuidSchema.nullable().optional(),
});

export const reportPostSchema = z.object({
  roomId: uuidSchema,
  reason: z.enum(REPORT_REASONS),
  details: z.string().max(1000).optional().default(""),
});

export const adminReportPatchSchema = z.object({
  status: z.enum(["resolved", "dismissed"]),
  note: z.string().max(500).optional(),
});

export const adminBanPostSchema = z.object({
  userId: uuidSchema,
  action: z.enum(["ban_temp", "ban_perm", "unban"]),
  durationMinutes: z.number().int().min(5).max(60 * 24 * 365).optional().default(60),
  reason: z.string().max(500).optional().default(""),
});
