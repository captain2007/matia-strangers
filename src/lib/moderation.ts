export const MAX_MESSAGE_LENGTH = 1000;

export interface ModerationResult {
  allowed: boolean;
  reason?: string;
  sanitizedContent: string;
}

/**
 * Configurable blocklist of severe harassment/spam terms.
 * Extend via environment variable or curated list in production.
 */
const DEFAULT_BLOCKED_TERMS: string[] = [
  // Add production moderation keywords here (kept minimal and configurable)
  "free nitro",
  "claim your prize",
  "crypto giveaway",
  "double your btc",
  "send seed phrase",
];

/**
 * Suspicious phishing / URL-shortener patterns commonly abused in anonymous chat.
 */
const PHISHING_PATTERNS: RegExp[] = [
  /\b(?:bit\.ly|tinyurl\.com|cutt\.ly|t\.co|rb\.gy|is\.gd)\/\S+/i,
  /\b(?:discord-nitro|steam-community|steamcommunity-\w+|free-robux|crypto-claim)\.\S+/i,
  /\b(?:https?:\/\/)?(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?\/\S*/i,
  /\b(?:login|verify|secure|wallet)[-.](?:support|claim|auth|check)\.\S+/i,
];

const EXTRA_BLOCKED_TERMS = (process.env.MODERATION_BLOCKED_TERMS || "")
  .split(",")
  .map((term) => term.trim().toLowerCase())
  .filter(Boolean);

const ALL_BLOCKED_TERMS = [...DEFAULT_BLOCKED_TERMS, ...EXTRA_BLOCKED_TERMS];

export function moderateMessage(rawContent: string): ModerationResult {
  // Normalize whitespace without stripping meaningful newlines
  const trimmed = rawContent.replace(/\r\n/g, "\n").trim();

  if (!trimmed) {
    return {
      allowed: false,
      reason: "Message cannot be empty.",
      sanitizedContent: "",
    };
  }

  if (trimmed.length > MAX_MESSAGE_LENGTH) {
    return {
      allowed: false,
      reason: `Messages cannot exceed ${MAX_MESSAGE_LENGTH} characters.`,
      sanitizedContent: "",
    };
  }

  // Strip ASCII control characters except newline and tab
  const cleaned = trimmed.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "");
  const lower = cleaned.toLowerCase();

  for (const term of ALL_BLOCKED_TERMS) {
    if (term && lower.includes(term)) {
      return {
        allowed: false,
        reason: "Message blocked by safety filter.",
        sanitizedContent: "",
      };
    }
  }

  for (const pattern of PHISHING_PATTERNS) {
    if (pattern.test(cleaned)) {
      return {
        allowed: false,
        reason: "Suspicious or shortened links are not allowed.",
        sanitizedContent: "",
      };
    }
  }

  return {
    allowed: true,
    sanitizedContent: cleaned,
  };
}
