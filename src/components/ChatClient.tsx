"use client";

import * as React from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  Ban,
  Flag,
  MoreVertical,
  Send,
  ShieldAlert,
  SkipForward,
  Sparkles,
  User,
} from "lucide-react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { BrandLogo } from "@/components/BrandLogo";
import { OnlineCounter } from "@/components/OnlineCounter";
import { ThemeToggle } from "@/components/ThemeToggle";
import { ReportModal } from "@/components/ReportModal";
import { createClient } from "@/lib/supabase/client";
import { getInitials } from "@/lib/aliases";
import { normalizeInterests } from "@/lib/interests";
import { MAX_MESSAGE_LENGTH } from "@/lib/moderation";
import type {
  AvatarInfo,
  BroadcastMessagePayload,
  BroadcastRoomEndedPayload,
  BroadcastTypingPayload,
  HeartbeatResult,
  JoinQueueResult,
  MessageRow,
  ReportReason,
  RoomEndReason,
  UserSessionRow,
} from "@/types/database";

type ChatState = "idle" | "searching" | "connected" | "partner_left" | "banned";

interface SystemEvent {
  id: string;
  kind: "system";
  text: string;
  created_at: string;
}

interface ChatMessage extends MessageRow {
  kind: "message";
}

type TimelineItem = ChatMessage | SystemEvent;

const INTERESTS_STORAGE_KEY = "matia_interests_v1";

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

function AvatarBadge({
  alias,
  color,
  size = "sm",
}: {
  alias: string;
  color: string;
  size?: "sm" | "md";
}) {
  const dim = size === "sm" ? "h-6 w-6 text-[10px]" : "h-7 w-7 text-[11px]";
  return (
    <span
      style={{ backgroundColor: color }}
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white ${dim}`}
      aria-hidden="true"
    >
      {getInitials(alias)}
    </span>
  );
}

export function ChatClient() {
  const prefersReducedMotion = useReducedMotion();
  const supabaseRef = React.useRef<ReturnType<typeof createClient> | null>(null);
  const getSupabase = () => {
    if (!supabaseRef.current) {
      supabaseRef.current = createClient();
    }
    return supabaseRef.current;
  };

  const [chatState, setChatState] = React.useState<ChatState>("idle");
  const [mySession, setMySession] = React.useState<UserSessionRow | null>(null);
  const [interests, setInterests] = React.useState<string[]>([]);

  const [roomId, setRoomId] = React.useState<string | null>(null);
  const [partnerAlias, setPartnerAlias] = React.useState<string>("Stranger");
  const [partnerAvatar, setPartnerAvatar] = React.useState<AvatarInfo>({
    seed: "slate-0",
    color: "#475569",
  });
  const [sharedInterests, setSharedInterests] = React.useState<string[]>([]);

  const [timeline, setTimeline] = React.useState<TimelineItem[]>([]);
  const [draft, setDraft] = React.useState("");
  const [sending, setSending] = React.useState(false);
  const [composerError, setComposerError] = React.useState<string | null>(null);
  const [partnerTyping, setPartnerTyping] = React.useState(false);
  const [endReason, setEndReason] = React.useState<RoomEndReason | null>(null);
  const [statusError, setStatusError] = React.useState<string | null>(null);

  const [menuOpen, setMenuOpen] = React.useState(false);
  const [reportOpen, setReportOpen] = React.useState(false);
  const [emojiOpen, setEmojiOpen] = React.useState(false);
  const EMOJIS=["😀","😂","🥹","😍","😎","🤔","😭","🙏","👍","👎","🔥","❤️","✨","🎉","👋","💯","😅","🤯","😴","🫡","🤝","👀","🎶","☕"];
  const [reportSubmitting, setReportSubmitting] = React.useState(false);
  const [reportError, setReportError] = React.useState<string | null>(null);

  // Refs for timers, channels, and avoiding stale closures
  const roomChannelRef = React.useRef<RealtimeChannel | null>(null);
  const userChannelRef = React.useRef<RealtimeChannel | null>(null);
  const activeRoomIdRef = React.useRef<string | null>(null);
  const chatStateRef = React.useRef<ChatState>("idle");
  const seenMessageIdsRef = React.useRef<Set<string>>(new Set());
  const pollTimerRef = React.useRef<ReturnType<typeof setInterval> | null>(null);
  const heartbeatTimerRef = React.useRef<ReturnType<typeof setInterval> | null>(null);
  const searchStartedAtRef = React.useRef<number>(0);
  const typingLastSentRef = React.useRef<number>(0);
  const typingClearTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastEscTimeRef = React.useRef<number>(0);
  const menuRef = React.useRef<HTMLDivElement>(null);
  const scrollEndRef = React.useRef<HTMLDivElement>(null);
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);

  activeRoomIdRef.current = roomId;
  chatStateRef.current = chatState;

  const appendSystemEvent = React.useCallback((text: string) => {
    setTimeline((prev) => [
      ...prev,
      {
        id: `sys-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        kind: "system",
        text,
        created_at: new Date().toISOString(),
      },
    ]);
  }, []);

  const appendMessage = React.useCallback((msg: MessageRow) => {
    if (seenMessageIdsRef.current.has(msg.id)) return;
    seenMessageIdsRef.current.add(msg.id);
    setTimeline((prev) => [...prev, { ...msg, kind: "message" }]);
  }, []);

  // Auto-scroll to bottom when timeline or typing indicator changes
  React.useEffect(() => {
    scrollEndRef.current?.scrollIntoView({
      behavior: prefersReducedMotion ? "auto" : "smooth",
      block: "end",
    });
  }, [timeline.length, partnerTyping, prefersReducedMotion]);

  // Close menu when clicking outside
  React.useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  // Auto-grow composer textarea
  React.useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [draft]);

  const cleanupRoomChannel = React.useCallback(() => {
    if (roomChannelRef.current) {
      void getSupabase().removeChannel(roomChannelRef.current);
      roomChannelRef.current = null;
    }
    if (typingClearTimerRef.current) {
      clearTimeout(typingClearTimerRef.current);
      typingClearTimerRef.current = null;
    }
    setPartnerTyping(false);
  }, []);

  const stopPolling = React.useCallback(() => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const enterConnectedRoom = React.useCallback(
    async (payload: {
      room_id: string;
      partner_alias: string;
      partner_avatar: AvatarInfo;
      shared_interests: string[];
    }) => {
      if (activeRoomIdRef.current === payload.room_id && chatStateRef.current === "connected") {
        return;
      }

      stopPolling();
      cleanupRoomChannel();
      seenMessageIdsRef.current.clear();

      setRoomId(payload.room_id);
      setPartnerAlias(payload.partner_alias || "Stranger");
      setPartnerAvatar(
        payload.partner_avatar ?? { seed: "slate-0", color: "#475569" }
      );
      setSharedInterests(payload.shared_interests ?? []);
      setEndReason(null);
      setComposerError(null);
      setStatusError(null);
      setChatState("connected");

      const initialEvents: TimelineItem[] = [
        {
          id: `sys-connected-${payload.room_id}`,
          kind: "system",
          text: `You found someone from ${(["Mercury","Venus","Earth","Mars","Jupiter","Saturn","Uranus","Neptune","Pluto"].includes(payload.partner_alias)?payload.partner_alias:["Mercury","Venus","Earth","Mars","Jupiter","Saturn","Uranus","Neptune","Pluto"][payload.room_id.charCodeAt(0)%9])}!`,
          created_at: new Date().toISOString(),
        },
      ];

      if (payload.shared_interests && payload.shared_interests.length > 0) {
        initialEvents.push({
          id: `sys-shared-${payload.room_id}`,
          kind: "system",
          text: `You both like ${payload.shared_interests.join(", ")}`,
          created_at: new Date().toISOString(),
        });
      }

      setTimeline(initialEvents);

      // Load any existing messages for idempotent reconnects
      try {
        const res = await fetch(
          `/api/messages?roomId=${encodeURIComponent(payload.room_id)}`
        );
        if (res.ok) {
          const data = (await res.json()) as { messages?: MessageRow[] };
          if (data.messages && data.messages.length > 0) {
            data.messages.forEach((m) => appendMessage(m));
          }
        }
      } catch {
        // Non-fatal
      }

      // Subscribe to private room channel for messages, typing, and room_ended
      const supabase = getSupabase();
      const channel = supabase.channel(`room:${payload.room_id}`, {
        config: { broadcast: { self: false } },
      });

      channel
        .on("broadcast", { event: "message" }, ({ payload: msg }) => {
          const typed = msg as BroadcastMessagePayload;
          if (typed && typed.id && typed.content) {
            setPartnerTyping(false);
            appendMessage(typed);
          }
        })
        .on("broadcast", { event: "typing" }, ({ payload: typing }) => {
          const typed = typing as BroadcastTypingPayload;
          if (!typed) return;
          if (typed.isTyping) {
            setPartnerTyping(true);
            if (typingClearTimerRef.current) {
              clearTimeout(typingClearTimerRef.current);
            }
            typingClearTimerRef.current = setTimeout(() => {
              setPartnerTyping(false);
            }, 3000);
          } else {
            setPartnerTyping(false);
          }
        })
        .on("broadcast", { event: "room_ended" }, ({ payload: ended }) => {
          const typed = ended as BroadcastRoomEndedPayload;
          if (!typed || typed.room_id !== activeRoomIdRef.current) return;
          cleanupRoomChannel();
          setEndReason(typed.reason ?? "disconnect");
          setChatState("partner_left");
          appendSystemEvent(
            typed.reason === "skip"
              ? "Stranger skipped to someone new."
              : typed.reason === "block"
              ? "This chat has ended."
              : typed.reason === "report"
              ? "This chat was ended for review."
              : typed.reason === "admin"
              ? "This chat was closed by a moderator."
              : "Stranger disconnected."
          );
        })
        .subscribe();

      roomChannelRef.current = channel;
    },
    [appendMessage, appendSystemEvent, cleanupRoomChannel, stopPolling]
  );

  const attemptMatch = React.useCallback(
    async (allowFallback: boolean, currentInterests: string[]) => {
      try {
        const res = await fetch("/api/match", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            interests: currentInterests,
            allowFallback,
          }),
        });

        const data = (await res.json().catch(() => ({}))) as JoinQueueResult & {
          error?: string;
        };

        if (res.status === 403 || data.status === "banned") {
          stopPolling();
          cleanupRoomChannel();
          setChatState("banned");
          setStatusError(data.error ?? "Your session is currently suspended.");
          return;
        }

        if (res.status === 429) {
          setStatusError(data.error ?? "Slow down a moment before rematching.");
          return;
        }

        if (!res.ok) {
          return;
        }

        if (data.status === "matched") {
          await enterConnectedRoom({
            room_id: data.room_id,
            partner_alias: data.partner_alias,
            partner_avatar: data.partner_avatar,
            shared_interests: data.shared_interests,
          });
        }
      } catch {
        // Keep polling gracefully on transient network blip
      }
    },
    [cleanupRoomChannel, enterConnectedRoom, stopPolling]
  );

  const startSearching = React.useCallback(
    async (overrideInterests?: string[]) => {
      const targetInterests = overrideInterests ?? interests;
      stopPolling();
      cleanupRoomChannel();

      setRoomId(null);
      setEndReason(null);
      setComposerError(null);
      setStatusError(null);
      setTimeline([]);
      seenMessageIdsRef.current.clear();
      setChatState("searching");
      searchStartedAtRef.current = Date.now();

      await attemptMatch(targetInterests.length === 0, targetInterests);

      // 3s RPC poll fallback so missed Broadcast wakeups never stall matching
      pollTimerRef.current = setInterval(() => {
        if (chatStateRef.current !== "searching") {
          stopPolling();
          return;
        }
        const waitedMs = Date.now() - searchStartedAtRef.current;
        const allowFallback = targetInterests.length === 0 || waitedMs >= 9000;
        void attemptMatch(allowFallback, targetInterests);
      }, 3000);
    },
    [attemptMatch, cleanupRoomChannel, interests, stopPolling]
  );

  // Initialize anonymous session, subscribe to user:<uid> wakeup, and start matching
  React.useEffect(() => {
    let mounted = true;

    const init = async () => {
      try {
        let storedInterests: string[] = [];
        try {
          const raw = sessionStorage.getItem(INTERESTS_STORAGE_KEY);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
              storedInterests = normalizeInterests(
                parsed.filter((x) => typeof x === "string")
              );
            }
          }
        } catch {
          // Ignore storage error
        }

        if (mounted) {
          setInterests(storedInterests);
        }

        const supabase = getSupabase();
        const { data: sessionData } = await supabase.auth.getSession();
        let activeUser = sessionData.session?.user ?? null;

        if (!activeUser) {
          const { data: anonData, error: anonError } =
            await supabase.auth.signInAnonymously();
          if (anonError || !anonData.user) {
            if (mounted) {
              setStatusError(
                anonError?.message ||
                  "Unable to start an anonymous session. Please refresh."
              );
            }
            return;
          }
          activeUser = anonData.user;
        }

        const sessionRes = await fetch("/api/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ interests: storedInterests }),
        });

        if (!sessionRes.ok) {
          if (mounted) {
            setStatusError("Could not initialize your anonymous profile.");
          }
          return;
        }

        const sessionPayload = (await sessionRes.json()) as {
          session: UserSessionRow;
        };

        if (!mounted) return;
        setMySession(sessionPayload.session);

        const isBanned =
          sessionPayload.session.is_banned &&
          (!sessionPayload.session.banned_until ||
            new Date(sessionPayload.session.banned_until).getTime() > Date.now());

        if (isBanned) {
          setChatState("banned");
          setStatusError("Your session is currently suspended for moderation review.");
          return;
        }

        // Subscribe to personal wakeup channel user:<uid>
        const userChannel = supabase.channel(`user:${activeUser.id}`, {
          config: { broadcast: { self: false } },
        });

        userChannel
          .on("broadcast", { event: "matched" }, ({ payload }) => {
            if (!mounted) return;
            const typed = payload as {
              room_id: string;
              partner_alias: string;
              partner_avatar: AvatarInfo;
              shared_interests: string[];
            };
            if (typed?.room_id) {
              void enterConnectedRoom(typed);
            }
          })
          .subscribe();

        userChannelRef.current = userChannel;

        await startSearching(storedInterests);
      } catch {
        if (mounted) {
          setStatusError("Connection error. Please try again.");
        }
      }
    };

    void init();

    return () => {
      mounted = false;
      stopPolling();
      cleanupRoomChannel();
      if (userChannelRef.current) {
        void getSupabase().removeChannel(userChannelRef.current);
        userChannelRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Heartbeat every 10s while searching or connected
  React.useEffect(() => {
    if (heartbeatTimerRef.current) {
      clearInterval(heartbeatTimerRef.current);
      heartbeatTimerRef.current = null;
    }

    if (chatState !== "searching" && chatState !== "connected") {
      return;
    }

    const sendBeat = async () => {
      try {
        const res = await fetch("/api/rooms/heartbeat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ roomId: activeRoomIdRef.current }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as HeartbeatResult;
        if (
          chatStateRef.current === "connected" &&
          data.room_status === "ended"
        ) {
          cleanupRoomChannel();
          setEndReason(data.end_reason ?? "disconnect");
          setChatState("partner_left");
          appendSystemEvent("Stranger disconnected.");
        }
      } catch {
        // Ignore transient failure
      }
    };

    heartbeatTimerRef.current = setInterval(() => {
      void sendBeat();
    }, 10_000);

    return () => {
      if (heartbeatTimerRef.current) {
        clearInterval(heartbeatTimerRef.current);
        heartbeatTimerRef.current = null;
      }
    };
  }, [appendSystemEvent, chatState, cleanupRoomChannel]);

  // Unexpected disconnect via navigator.sendBeacon on pagehide
  React.useEffect(() => {
    const handlePageHide = () => {
      const currentRoom = activeRoomIdRef.current;
      if (currentRoom && chatStateRef.current === "connected") {
        const blob = new Blob(
          [JSON.stringify({ roomId: currentRoom, reason: "disconnect" })],
          { type: "application/json" }
        );
        navigator.sendBeacon("/api/rooms/leave", blob);
      } else if (chatStateRef.current === "searching") {
        void fetch("/api/match", { method: "DELETE", keepalive: true });
      }
    };

    window.addEventListener("pagehide", handlePageHide);
    return () => window.removeEventListener("pagehide", handlePageHide);
  }, []);

  const handleSkipOrNext = React.useCallback(async () => {
    setMenuOpen(false);
    setComposerError(null);
    const currentRoom = activeRoomIdRef.current;

    if (currentRoom && chatStateRef.current === "connected") {
      cleanupRoomChannel();
      try {
        await fetch("/api/rooms/leave", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ roomId: currentRoom, reason: "skip" }),
        });
      } catch {
        // Proceed to next match
      }
    }

    await startSearching();
  }, [cleanupRoomChannel, startSearching]);

  // Double-Esc shortcut to skip
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (reportOpen) {
        setReportOpen(false);
        return;
      }
      if (menuOpen) {
        setMenuOpen(false);
        return;
      }
      if(chatStateRef.current==="connected"||chatStateRef.current==="partner_left"){void handleSkipOrNext();}
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleSkipOrNext, menuOpen, reportOpen]);

  const handleBlock = async () => {
    setMenuOpen(false);
    const currentRoom = activeRoomIdRef.current;
    if (!currentRoom) return;

    cleanupRoomChannel();
    try {
      await fetch("/api/rooms/block", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ roomId: currentRoom }),
      });
    } catch {
      // Non-fatal
    }

    setEndReason("block");
    setChatState("partner_left");
    appendSystemEvent("You blocked this user. You will not be matched again.");
  };

  const handleReportSubmit = async (reason: ReportReason, details: string) => {
    const currentRoom = activeRoomIdRef.current;
    if (!currentRoom) return;

    setReportSubmitting(true);
    setReportError(null);

    try {
      const res = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomId: currentRoom,
          reason,
          details,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setReportError(data.error ?? "Failed to submit report.");
        setReportSubmitting(false);
        return;
      }

      setReportSubmitting(false);
      setReportOpen(false);
      cleanupRoomChannel();
      setEndReason("report");
      setChatState("partner_left");
      appendSystemEvent("Report submitted. Thank you for keeping Matia Strangers safe.");
    } catch {
      setReportError("Network error while submitting report.");
      setReportSubmitting(false);
    }
  };

  const emitTyping = (isTyping: boolean) => {
    if (!roomChannelRef.current || chatStateRef.current !== "connected") return;
    const now = Date.now();
    if (isTyping && now - typingLastSentRef.current < 1500) return;
    typingLastSentRef.current = now;

    void roomChannelRef.current.send({
      type: "broadcast",
      event: "typing",
      payload: {
        userId: mySession?.user_id ?? "",
        isTyping,
      },
    });
  };

  const handleSendMessage = async () => {
    const trimmed = draft.trim();
    if (!trimmed || !roomId || sending || chatState !== "connected") return;

    setSending(true);
    setComposerError(null);
    emitTyping(false);

    try {
      const res = await fetch("/api/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ roomId, content: trimmed }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        message?: MessageRow;
        error?: string;
      };

      if (!res.ok || !data.message) {
        setComposerError(data.error ?? "Could not send message.");
        setSending(false);
        return;
      }

      appendMessage(data.message);
      if (roomChannelRef.current) {
  void roomChannelRef.current.send({
    type: "broadcast",
    event: "message",
    payload: data.message,
  });
}
      setDraft("");
      setSending(false);
      requestAnimationFrame(()=>textareaRef.current?.focus());
    } catch {
      setComposerError("Network error. Message was not sent.");
      setSending(false);
    }
  };

  const handleComposerKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void handleSendMessage();
    }
  };

  const statusPill =
    chatState === "connected"
      ? { label: "Connected", dot: "bg-ok" }
      : chatState === "searching"
      ? { label: "Searching...", dot: "bg-warn animate-pulse" }
      : chatState === "partner_left"
      ? { label: "Ended", dot: "bg-ink-subtle" }
      : chatState === "banned"
      ? { label: "Suspended", dot: "bg-danger" }
      : { label: "Idle", dot: "bg-ink-subtle" };

  return (
    <div className="chat-viewport flex flex-col bg-canvas text-ink">
      {/* Top Bar */}
      <header className="z-20 flex shrink-0 items-center justify-between gap-2 border-b border-line bg-surface/95 px-3 py-2.5 backdrop-blur-md sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
          <Link
            href="/"
            className="shrink-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            aria-label="Back to home"
          >
            <BrandLogo size="lg" showWordmark />
          </Link><div className="shrink-0"><OnlineCounter compact /></div>

          <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-canvas px-2.5 py-1 text-[11px] font-medium text-ink-muted">
            <span className={`h-2 w-2 rounded-full ${statusPill.dot}`} />
            <span className="hidden xs:inline">{statusPill.label}</span>
          </span>

          {/* Identity badges when connected */}
          {chatState === "connected" && (
            <div className="flex min-w-0 items-center gap-1.5 text-xs">
              <div className="hidden items-center gap-1.5 rounded-full border border-line bg-surface-elevated/60 py-0.5 pl-0.5 pr-2 sm:inline-flex">
                <AvatarBadge
                  alias={mySession?.display_alias ?? "You"}
                  color={mySession?.avatar_color ?? "#0F766E"}
                />
                <span className="truncate font-medium text-ink">
                  {mySession?.display_alias ?? "You"}
                </span>
              </div>
              <span className="hidden text-ink-subtle sm:inline">vs</span>
              <div className="inline-flex min-w-0 items-center gap-1.5 rounded-full border border-line bg-surface-elevated/60 py-0.5 pl-0.5 pr-2">
                <AvatarBadge alias={partnerAlias} color={partnerAvatar.color} />
                <span className="truncate font-medium text-ink">{partnerAlias}</span>
              </div>
            </div>
          )}

          {chatState === "connected" && sharedInterests.length > 0 && (
            <span className="hidden items-center gap-1 rounded-full bg-accent/10 px-2.5 py-1 text-[11px] font-medium text-accent lg:inline-flex">
              <Sparkles className="h-3 w-3" />
              {sharedInterests.slice(0, 2).join(", ")}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <ThemeToggle />

          {(chatState === "connected" || chatState === "partner_left") && (
            <button
              type="button"
              onClick={() => void handleSkipOrNext()}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-ink px-3.5 text-xs font-semibold text-canvas transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <SkipForward className="h-3.5 w-3.5" />
              <span>{chatState === "connected" ? "Skip" : "Next"}</span>
            </button>
          )}

          {roomId && (chatState === "connected" || chatState === "partner_left") && (
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((prev) => !prev)}
                aria-label="Conversation actions"
                aria-expanded={menuOpen}
                className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-line bg-surface text-ink-muted transition-colors hover:bg-surface-elevated hover:text-ink"
              >
                <MoreVertical className="h-4 w-4" />
              </button>

              <AnimatePresence>
                {menuOpen && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.96, y: -4 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.96, y: -4 }}
                    transition={{ duration: 0.14 }}
                    className="absolute right-0 mt-2 w-44 overflow-hidden rounded-2xl border border-line bg-surface p-1 shadow-lg"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        setReportError(null);
                        setReportOpen(true);
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-danger hover:bg-danger/10"
                    >
                      <Flag className="h-3.5 w-3.5" />
                      Report stranger
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleBlock()}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-ink-muted hover:bg-surface-elevated hover:text-ink"
                    >
                      <Ban className="h-3.5 w-3.5" />
                      Block &amp; leave
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}
        </div>
      </header>

      {/* Main Message Stream / State Area */}
      <main className="relative flex-1 overflow-y-auto px-4 py-5 sm:px-6">
        <div className="mx-auto flex h-full w-full max-w-2xl flex-col">
          <AnimatePresence mode="wait">
            {chatState === "searching" && (
              <motion.div
                key="searching"
                initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReducedMotion ? undefined : { opacity: 0, y: -8 }}
                transition={{ duration: 0.25 }}
                className="my-auto flex flex-col items-center justify-center py-12 text-center"
              >
                <div className="relative mb-7 flex h-24 w-24 items-center justify-center">
                  <span className="absolute inset-0 rounded-full border border-accent/25 animate-orbit-slow">
                    <span className="absolute -top-1 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rounded-full bg-accent" />
                  </span>
                  <span className="absolute inset-3 rounded-full border border-line animate-orbit-reverse">
                    <span className="absolute -bottom-1 left-1/2 h-2 w-2 -translate-x-1/2 rounded-full bg-ink-muted" />
                  </span>
                  <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl border border-line bg-surface shadow-sm">
                    <User className="h-5 w-5 text-accent" strokeWidth={1.75} />
                  </span>
                </div>

                <h2 className="text-lg font-semibold tracking-tight text-ink">
                  Finding someone to talk to
                </h2>
                <p className="mt-1.5 max-w-xs text-sm text-ink-muted">
                  {interests.length > 0
                    ? `Matching on ${interests.join(", ")} first, then anyone available.`
                    : "Matching you with a real person online right now."}
                </p>

                {statusError && (
                  <p className="mt-4 rounded-xl border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger">
                    {statusError}
                  </p>
                )}

                <Link
                  href="/"
                  className="mt-6 rounded-full border border-line bg-surface px-4 py-2 text-xs font-medium text-ink-muted transition-colors hover:bg-surface-elevated hover:text-ink"
                >
                  Cancel &amp; return home
                </Link>
              </motion.div>
            )}

            {chatState === "banned" && (
              <motion.div
                key="banned"
                initial={prefersReducedMotion ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                className="my-auto flex flex-col items-center justify-center py-12 text-center"
              >
                <span className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-danger/10 text-danger">
                  <ShieldAlert className="h-6 w-6" />
                </span>
                <h2 className="text-lg font-semibold text-ink">Session suspended</h2>
                <p className="mt-2 max-w-sm text-sm text-ink-muted">
                  {statusError ||
                    "Your anonymous session has been temporarily suspended due to community safety reports."}
                </p>
                <Link
                  href="/"
                  className="mt-6 rounded-full border border-line bg-surface px-4 py-2 text-xs font-medium text-ink hover:bg-surface-elevated"
                >
                  Return home
                </Link>
              </motion.div>
            )}

            {(chatState === "connected" || chatState === "partner_left") && (
              <motion.div
                key={roomId ?? "room"}
                initial={prefersReducedMotion ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.2 }}
                className="flex flex-1 flex-col space-y-2.5 pb-4"
              >
                {timeline.map((item) => {
                  if (item.kind === "system") {
                    return (
                      <div key={item.id} className="my-2 flex justify-center">
                        <span className="rounded-full border border-line bg-surface-elevated/70 px-3 py-1 text-[11px] font-medium text-ink-muted">
                          {item.text}
                        </span>
                      </div>
                    );
                  }

                  const isSelf = item.sender_id === mySession?.user_id;

                  return (
                    <motion.div
                      key={item.id}
                      initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.16, ease: "easeOut" }}
                      className={`flex flex-col ${isSelf ? "items-end" : "items-start"}`}
                    >
                      <div
                        className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words sm:max-w-[75%] ${
                          isSelf
                            ? "rounded-br-md bg-bubble-self text-bubble-self-ink"
                            : "rounded-bl-md border border-line/70 bg-bubble-peer text-bubble-peer-ink"
                        }`}
                      >
                        {item.content}
                      </div>
                      <span className="mt-1 px-1 text-[10px] font-mono tabular-nums text-ink-subtle">
                        {formatTime(item.created_at)}
                      </span>
                    </motion.div>
                  );
                })}

                {/* Typing Indicator */}
                <AnimatePresence>
                  {partnerTyping && chatState === "connected" && (
                    <motion.div
                      initial={prefersReducedMotion ? false : { opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={prefersReducedMotion ? undefined : { opacity: 0 }}
                      className="flex items-start pt-1"
                    >
                      <div className="inline-flex items-center gap-1 rounded-2xl rounded-bl-md border border-line/70 bg-bubble-peer px-3.5 py-2.5">
                        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-ink-subtle [animation-delay:0ms]" />
                        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-ink-subtle [animation-delay:140ms]" />
                        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-ink-subtle [animation-delay:280ms]" />
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Partner left inline CTA */}
                {chatState === "partner_left" && (
                  <div className="mt-4 flex flex-col items-center justify-center rounded-2xl border border-line bg-surface p-4 text-center">
                    <p className="text-sm font-medium text-ink">
                      {endReason === "block"
                        ? "User blocked"
                        : endReason === "report"
                        ? "Conversation reported"
                        : "Conversation ended"}
                    </p>
                    <p className="mt-1 text-xs text-ink-muted">
                      Ready to meet someone else? Press Esc or click below.
                    </p>
                    <button
                      type="button"
                      onClick={() => void handleSkipOrNext()}
                      className="mt-3 inline-flex items-center gap-2 rounded-full bg-accent px-5 py-2 text-xs font-semibold text-accent-ink transition-colors hover:bg-accent-hover"
                    >
                      <span>Next Stranger</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                <div ref={scrollEndRef} />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </main>

      {/* Bottom Composer */}
      <footer className="shrink-0 border-t border-line bg-surface/95 px-3 py-2.5 backdrop-blur-md sm:px-5 sm:py-3">
        <div className="mx-auto w-full max-w-2xl">
          {composerError && (
            <p className="mb-2 rounded-xl border border-danger/30 bg-danger/10 px-3 py-1.5 text-xs text-danger">
              {composerError}
            </p>
          )}

          <div className="flex items-end gap-2">
            <button type="button" onClick={()=>void handleSkipOrNext()} disabled={chatState!=="connected"&&chatState!=="partner_left"} aria-label="Skip or next stranger" className="inline-flex h-10 shrink-0 items-center justify-center rounded-2xl border border-line bg-canvas px-3 text-xs font-semibold text-ink hover:bg-surface-elevated disabled:opacity-40">{chatState==="partner_left"?"New":"Esc"}</button><div className="relative flex-1">
              <textarea
                ref={textareaRef}
                rows={1}
                value={draft}
                maxLength={MAX_MESSAGE_LENGTH}
                disabled={chatState !== "connected"}
                onChange={(e) => {
                  setDraft(e.target.value);
                  if (e.target.value.trim().length > 0) {
                    emitTyping(true);
                  }
                }}
                onKeyDown={handleComposerKeyDown}
                placeholder={
                  chatState === "connected"
                    ? "Write a message... (Enter to send, Shift+Enter for newline)"
                    : chatState === "searching"
                    ? "Waiting for a match..."
                    : "Start a new chat to send messages"
                }
                className="block max-h-[140px] w-full resize-none rounded-2xl border border-line bg-canvas px-4 py-2.5 pr-16 text-sm leading-relaxed text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 disabled:opacity-60"
              />
              {draft.length >= 750 && (
                <span
                  className={`pointer-events-none absolute bottom-2.5 right-3 font-mono text-[10px] tabular-nums ${
                    draft.length >= 960 ? "text-danger" : "text-ink-subtle"
                  }`}
                >
                  {draft.length}/{MAX_MESSAGE_LENGTH}
                </span>
              )}
            </div>

            <div className="relative shrink-0"><button type="button" onClick={()=>setEmojiOpen(o=>!o)} disabled={chatState!=="connected"} aria-label="Insert emoji" className="inline-flex h-10 w-10 items-center justify-center rounded-2xl border border-line bg-canvas text-base hover:bg-surface-elevated disabled:opacity-40">😊</button>{emojiOpen&&chatState==="connected"&&(<div className="absolute bottom-12 right-0 z-30 grid w-60 grid-cols-6 gap-1 rounded-2xl border border-line bg-surface p-2 shadow-lg">{EMOJIS.map(em=>(<button key={em} type="button" onClick={()=>{setDraft(d=>d+em);setEmojiOpen(false);textareaRef.current?.focus();}} className="flex h-8 w-8 items-center justify-center rounded-lg text-lg hover:bg-surface-elevated">{em}</button>))}</div>)}</div><button
              type="button"
              onClick={() => { setEmojiOpen(false); void handleSendMessage(); }}
              disabled={chatState !== "connected" || !draft.trim() || sending}
              aria-label="Send message"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-accent text-accent-ink transition-colors hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-40"
            >
              <Send className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-1.5 flex items-center justify-between px-1 text-[10px] text-ink-subtle">
            <span>Plain text only · Press Esc to skip</span>
            <span>{chatState === "connected" ? "End-to-room private channel" : ""}</span>
          </div>
        </div>
      </footer>

      <ReportModal
        open={reportOpen}
        partnerAlias={partnerAlias}
        submitting={reportSubmitting}
        error={reportError}
        onClose={() => setReportOpen(false)}
        onSubmit={handleReportSubmit}
      />
    </div>
  );
}
