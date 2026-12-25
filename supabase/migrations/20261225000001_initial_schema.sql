-- Matia Strangers — Initial Production Schema
-- Strictly no language columns, no mock data, full RLS, atomic PL/pgSQL RPCs.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------------------------------------------------------------------------
-- Helper: Check if the current JWT belongs to an admin
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin',
    false
  );
$$;

-- ---------------------------------------------------------------------------
-- 1. user_sessions
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_sessions (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_alias text NOT NULL CHECK (char_length(display_alias) BETWEEN 2 AND 48),
  avatar_seed text NOT NULL DEFAULT 'amber-0',
  avatar_color text NOT NULL DEFAULT '#D97706',
  interests text[] NOT NULL DEFAULT '{}' CHECK (cardinality(interests) <= 5),
  is_banned boolean NOT NULL DEFAULT false,
  banned_until timestamptz,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_user_sessions_last_seen
  ON public.user_sessions (last_seen_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_sessions_banned
  ON public.user_sessions (is_banned, banned_until)
  WHERE is_banned = true;

-- ---------------------------------------------------------------------------
-- 2. match_queue
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.match_queue (
  user_id uuid PRIMARY KEY REFERENCES public.user_sessions(user_id) ON DELETE CASCADE,
  interests text[] NOT NULL DEFAULT '{}' CHECK (cardinality(interests) <= 5),
  joined_at timestamptz NOT NULL DEFAULT now(),
  last_heartbeat timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_match_queue_joined
  ON public.match_queue (joined_at ASC);

CREATE INDEX IF NOT EXISTS idx_match_queue_heartbeat
  ON public.match_queue (last_heartbeat ASC);

CREATE INDEX IF NOT EXISTS idx_match_queue_interests
  ON public.match_queue USING GIN (interests);

-- ---------------------------------------------------------------------------
-- 3. chat_rooms
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.chat_rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_a uuid NOT NULL REFERENCES public.user_sessions(user_id) ON DELETE CASCADE,
  user_b uuid NOT NULL REFERENCES public.user_sessions(user_id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'ended')),
  ended_by uuid REFERENCES public.user_sessions(user_id) ON DELETE SET NULL,
  end_reason text CHECK (end_reason IN ('skip', 'disconnect', 'block', 'report', 'admin')),
  shared_interests text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz,
  CONSTRAINT chat_rooms_no_self_match CHECK (user_a <> user_b),
  CONSTRAINT chat_rooms_ordered_users CHECK (user_a < user_b)
);

CREATE INDEX IF NOT EXISTS idx_chat_rooms_status
  ON public.chat_rooms (status, created_at DESC);

-- Partial unique indexes ensuring a user can only be in one active room at a time
CREATE UNIQUE INDEX IF NOT EXISTS idx_chat_rooms_active_user_a
  ON public.chat_rooms (user_a)
  WHERE status = 'active';

CREATE UNIQUE INDEX IF NOT EXISTS idx_chat_rooms_active_user_b
  ON public.chat_rooms (user_b)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_chat_rooms_ended_at
  ON public.chat_rooms (ended_at)
  WHERE status = 'ended';

-- ---------------------------------------------------------------------------
-- 4. messages
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.chat_rooms(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES public.user_sessions(user_id) ON DELETE CASCADE,
  content text NOT NULL CHECK (char_length(content) BETWEEN 1 AND 1000),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_messages_room_created
  ON public.messages (room_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_messages_sender_created
  ON public.messages (sender_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- 5. user_skips (3-minute default cooldown)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_skips (
  user_id uuid NOT NULL REFERENCES public.user_sessions(user_id) ON DELETE CASCADE,
  skipped_user_id uuid NOT NULL REFERENCES public.user_sessions(user_id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '3 minutes'),
  PRIMARY KEY (user_id, skipped_user_id),
  CHECK (user_id <> skipped_user_id)
);

CREATE INDEX IF NOT EXISTS idx_user_skips_expires_at
  ON public.user_skips (expires_at);

-- ---------------------------------------------------------------------------
-- 6. user_blocks
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_blocks (
  blocker_id uuid NOT NULL REFERENCES public.user_sessions(user_id) ON DELETE CASCADE,
  blocked_id uuid NOT NULL REFERENCES public.user_sessions(user_id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
);

CREATE INDEX IF NOT EXISTS idx_user_blocks_blocker_blocked
  ON public.user_blocks (blocker_id, blocked_id);

CREATE INDEX IF NOT EXISTS idx_user_blocks_blocked
  ON public.user_blocks (blocked_id);

-- ---------------------------------------------------------------------------
-- 7. reports
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.chat_rooms(id) ON DELETE CASCADE,
  reporter_id uuid NOT NULL REFERENCES public.user_sessions(user_id) ON DELETE CASCADE,
  reported_id uuid NOT NULL REFERENCES public.user_sessions(user_id) ON DELETE CASCADE,
  reason text NOT NULL CHECK (reason IN (
    'Harassment',
    'Spam / Bot',
    'Inappropriate Content',
    'Underage Safety',
    'Other'
  )),
  details text NOT NULL DEFAULT '' CHECK (char_length(details) <= 1000),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved', 'dismissed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  resolved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  CONSTRAINT reports_no_self_report CHECK (reporter_id <> reported_id)
);

CREATE INDEX IF NOT EXISTS idx_reports_status
  ON public.reports (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_reports_room_id
  ON public.reports (room_id);

CREATE INDEX IF NOT EXISTS idx_reports_reported_created
  ON public.reports (reported_id, created_at DESC);

-- Prevent duplicate open reports from the same reporter for the same room
CREATE UNIQUE INDEX IF NOT EXISTS idx_reports_unique_reporter_room
  ON public.reports (room_id, reporter_id);

-- ---------------------------------------------------------------------------
-- 8. rate_limits (DB-backed sliding window counter)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.rate_limits (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL,
  action text NOT NULL,
  fingerprint text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_rate_limits_lookup
  ON public.rate_limits (user_id, action, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_rate_limits_created
  ON public.rate_limits (created_at);

-- ---------------------------------------------------------------------------
-- 9. admin_audit_logs
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  action text NOT NULL,
  target_type text NOT NULL,
  target_id text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_created
  ON public.admin_audit_logs (created_at DESC);

-- ---------------------------------------------------------------------------
-- Auto-flagging trigger: >= 3 unique open reports in 24h => 1-hour suspension
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_report_auto_flag()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_unique_reporters integer;
BEGIN
  SELECT COUNT(DISTINCT reporter_id)
    INTO v_unique_reporters
    FROM public.reports
   WHERE reported_id = NEW.reported_id
     AND status = 'open'
     AND created_at >= now() - interval '24 hours';

  IF v_unique_reporters >= 3 THEN
    UPDATE public.user_sessions
       SET is_banned = true,
           banned_until = GREATEST(
             COALESCE(banned_until, now()),
             now() + interval '1 hour'
           )
     WHERE user_id = NEW.reported_id
       AND (is_banned = false OR (banned_until IS NOT NULL AND banned_until < now() + interval '1 hour'));

    UPDATE public.chat_rooms
       SET status = 'ended',
           ended_by = NEW.reporter_id,
           end_reason = 'report',
           ended_at = now()
     WHERE status = 'active'
       AND (user_a = NEW.reported_id OR user_b = NEW.reported_id);

    DELETE FROM public.match_queue WHERE user_id = NEW.reported_id;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_reports_auto_flag ON public.reports;
CREATE TRIGGER trg_reports_auto_flag
  AFTER INSERT ON public.reports
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_report_auto_flag();

-- ---------------------------------------------------------------------------
-- Utility: Check whether a user is actively banned
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_user_banned(p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.user_sessions s
     WHERE s.user_id = p_user_id
       AND s.is_banned = true
       AND (s.banned_until IS NULL OR s.banned_until > now())
  );
$$;

-- ---------------------------------------------------------------------------
-- RPC: join_queue_and_match
-- Race-condition-proof atomic matching using FOR UPDATE SKIP LOCKED
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.join_queue_and_match(
  p_interests text[] DEFAULT '{}',
  p_allow_fallback boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_normalized_interests text[];
  v_existing_room public.chat_rooms%ROWTYPE;
  v_partner_id uuid;
  v_partner_interests text[];
  v_shared_interests text[];
  v_partner_session public.user_sessions%ROWTYPE;
  v_new_room public.chat_rooms%ROWTYPE;
  v_user_a uuid;
  v_user_b uuid;
  v_partner_uid uuid;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('status', 'unauthorized');
  END IF;

  -- Ensure caller exists in user_sessions
  IF NOT EXISTS (SELECT 1 FROM public.user_sessions WHERE user_id = v_uid) THEN
    RETURN jsonb_build_object('status', 'missing_profile');
  END IF;

  -- Reject actively banned callers
  IF public.is_user_banned(v_uid) THEN
    RETURN jsonb_build_object('status', 'banned');
  END IF;

  -- Auto-clear expired temporary ban flags for caller
  UPDATE public.user_sessions
     SET is_banned = false,
         banned_until = NULL
   WHERE user_id = v_uid
     AND is_banned = true
     AND banned_until IS NOT NULL
     AND banned_until <= now();

  -- Normalize interests: lowercase, trim, non-empty, distinct, max 5, max 20 chars each
  SELECT COALESCE(array_agg(DISTINCT val ORDER BY val), '{}')
    INTO v_normalized_interests
    FROM (
      SELECT left(btrim(lower(x)), 20) AS val
        FROM unnest(COALESCE(p_interests, '{}')) AS x
       WHERE btrim(lower(x)) <> ''
       LIMIT 5
    ) t;

  -- Update caller's profile heartbeat and interests
  UPDATE public.user_sessions
     SET interests = v_normalized_interests,
         last_seen_at = now()
   WHERE user_id = v_uid;

  -- 1. Sweep stale queue rows (> 25s without heartbeat)
  DELETE FROM public.match_queue
   WHERE last_heartbeat < now() - interval '25 seconds';

  -- Also clear expired skips opportunistically
  DELETE FROM public.user_skips
   WHERE expires_at <= now();

  -- 2. Idempotent reconnect: return caller's active room if one exists
  SELECT *
    INTO v_existing_room
    FROM public.chat_rooms
   WHERE status = 'active'
     AND (user_a = v_uid OR user_b = v_uid)
   LIMIT 1;

  IF FOUND THEN
    v_partner_uid := CASE WHEN v_existing_room.user_a = v_uid
                          THEN v_existing_room.user_b
                          ELSE v_existing_room.user_a END;

    SELECT * INTO v_partner_session
      FROM public.user_sessions
     WHERE user_id = v_partner_uid;

    DELETE FROM public.match_queue WHERE user_id = v_uid;

    RETURN jsonb_build_object(
      'status', 'matched',
      'room_id', v_existing_room.id,
      'partner_id', v_partner_uid,
      'partner_alias', COALESCE(v_partner_session.display_alias, 'Stranger'),
      'partner_avatar', jsonb_build_object(
        'seed', COALESCE(v_partner_session.avatar_seed, 'slate-0'),
        'color', COALESCE(v_partner_session.avatar_color, '#64748B')
      ),
      'shared_interests', COALESCE(v_existing_room.shared_interests, '{}')
    );
  END IF;

  -- 3. Priority 1: Overlapping interests (oldest waiter first), FOR UPDATE SKIP LOCKED
  IF cardinality(v_normalized_interests) > 0 THEN
    SELECT q.user_id, q.interests
      INTO v_partner_id, v_partner_interests
      FROM public.match_queue q
      JOIN public.user_sessions s ON s.user_id = q.user_id
     WHERE q.user_id <> v_uid
       AND q.last_heartbeat >= now() - interval '25 seconds'
       AND NOT (s.is_banned = true AND (s.banned_until IS NULL OR s.banned_until > now()))
       AND NOT EXISTS (
         SELECT 1 FROM public.chat_rooms cr
          WHERE cr.status = 'active'
            AND (cr.user_a = q.user_id OR cr.user_b = q.user_id)
       )
       AND NOT EXISTS (
         SELECT 1 FROM public.user_blocks b
          WHERE (b.blocker_id = v_uid AND b.blocked_id = q.user_id)
             OR (b.blocker_id = q.user_id AND b.blocked_id = v_uid)
       )
       AND NOT EXISTS (
         SELECT 1 FROM public.user_skips sk
          WHERE sk.expires_at > now()
            AND ((sk.user_id = v_uid AND sk.skipped_user_id = q.user_id)
              OR (sk.user_id = q.user_id AND sk.skipped_user_id = v_uid))
       )
       AND q.interests && v_normalized_interests
     ORDER BY q.joined_at ASC
     LIMIT 1
     FOR UPDATE OF q SKIP LOCKED;
  END IF;

  -- 4. Priority 2: Any available queued user (oldest waiter first)
  IF v_partner_id IS NULL AND (p_allow_fallback OR cardinality(v_normalized_interests) = 0) THEN
      SELECT q.user_id, q.interests
        INTO v_partner_id, v_partner_interests
        FROM public.match_queue q
        JOIN public.user_sessions s ON s.user_id = q.user_id
       WHERE q.user_id <> v_uid
         AND q.last_heartbeat >= now() - interval '25 seconds'
         AND NOT (s.is_banned = true AND (s.banned_until IS NULL OR s.banned_until > now()))
         AND NOT EXISTS (
           SELECT 1 FROM public.chat_rooms cr
            WHERE cr.status = 'active'
              AND (cr.user_a = q.user_id OR cr.user_b = q.user_id)
         )
         AND NOT EXISTS (
           SELECT 1 FROM public.user_blocks b
            WHERE (b.blocker_id = v_uid AND b.blocked_id = q.user_id)
               OR (b.blocker_id = q.user_id AND b.blocked_id = v_uid)
         )
         AND NOT EXISTS (
           SELECT 1 FROM public.user_skips sk
            WHERE sk.expires_at > now()
              AND ((sk.user_id = v_uid AND sk.skipped_user_id = q.user_id)
                OR (sk.user_id = q.user_id AND sk.skipped_user_id = v_uid))
         )
       ORDER BY q.joined_at ASC
       LIMIT 1
       FOR UPDATE OF q SKIP LOCKED;
  END IF;

  -- 5. If matched: atomically remove both from queue and create one active room
  IF v_partner_id IS NOT NULL THEN
    DELETE FROM public.match_queue
     WHERE user_id IN (v_uid, v_partner_id);

    SELECT COALESCE(array_agg(DISTINCT val ORDER BY val), '{}')
      INTO v_shared_interests
      FROM unnest(v_normalized_interests) AS val
     WHERE val = ANY(COALESCE(v_partner_interests, '{}'));

    v_user_a := LEAST(v_uid, v_partner_id);
    v_user_b := GREATEST(v_uid, v_partner_id);

    INSERT INTO public.chat_rooms (user_a, user_b, status, shared_interests)
    VALUES (v_user_a, v_user_b, 'active', v_shared_interests)
    RETURNING * INTO v_new_room;

    SELECT * INTO v_partner_session
      FROM public.user_sessions
     WHERE user_id = v_partner_id;

    RETURN jsonb_build_object(
      'status', 'matched',
      'room_id', v_new_room.id,
      'partner_id', v_partner_id,
      'partner_alias', COALESCE(v_partner_session.display_alias, 'Stranger'),
      'partner_avatar', jsonb_build_object(
        'seed', COALESCE(v_partner_session.avatar_seed, 'slate-0'),
        'color', COALESCE(v_partner_session.avatar_color, '#64748B')
      ),
      'shared_interests', COALESCE(v_new_room.shared_interests, '{}')
    );
  END IF;

  -- 6. Waiting: upsert caller into match_queue with fresh heartbeat
  INSERT INTO public.match_queue (user_id, interests, joined_at, last_heartbeat)
  VALUES (v_uid, v_normalized_interests, now(), now())
  ON CONFLICT (user_id) DO UPDATE
    SET interests = EXCLUDED.interests,
        last_heartbeat = now();

  RETURN jsonb_build_object('status', 'waiting');
EXCEPTION
  WHEN unique_violation THEN
    -- Handle ultra-rare concurrent insert race by returning the newly active room
    SELECT *
      INTO v_existing_room
      FROM public.chat_rooms
     WHERE status = 'active'
       AND (user_a = v_uid OR user_b = v_uid)
     LIMIT 1;

    IF FOUND THEN
      v_partner_uid := CASE WHEN v_existing_room.user_a = v_uid
                            THEN v_existing_room.user_b
                            ELSE v_existing_room.user_a END;

      SELECT * INTO v_partner_session
        FROM public.user_sessions
       WHERE user_id = v_partner_uid;

      RETURN jsonb_build_object(
        'status', 'matched',
        'room_id', v_existing_room.id,
        'partner_id', v_partner_uid,
        'partner_alias', COALESCE(v_partner_session.display_alias, 'Stranger'),
        'partner_avatar', jsonb_build_object(
          'seed', COALESCE(v_partner_session.avatar_seed, 'slate-0'),
          'color', COALESCE(v_partner_session.avatar_color, '#64748B')
        ),
        'shared_interests', COALESCE(v_existing_room.shared_interests, '{}')
      );
    END IF;

    RETURN jsonb_build_object('status', 'waiting');
END;
$$;

-- ---------------------------------------------------------------------------
-- RPC: leave_or_skip_room
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.leave_or_skip_room(
  p_room_id uuid,
  p_reason text DEFAULT 'skip'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_room public.chat_rooms%ROWTYPE;
  v_partner_id uuid;
  v_safe_reason text;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'unauthorized');
  END IF;

  v_safe_reason := CASE
    WHEN p_reason IN ('skip', 'disconnect', 'block', 'report') THEN p_reason
    ELSE 'skip'
  END;

  SELECT *
    INTO v_room
    FROM public.chat_rooms
   WHERE id = p_room_id
     AND (user_a = v_uid OR user_b = v_uid)
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'room_not_found');
  END IF;

  v_partner_id := CASE WHEN v_room.user_a = v_uid THEN v_room.user_b ELSE v_room.user_a END;

  IF v_room.status = 'active' THEN
    UPDATE public.chat_rooms
       SET status = 'ended',
           ended_by = v_uid,
           end_reason = v_safe_reason,
           ended_at = now()
     WHERE id = p_room_id;
  END IF;

  -- Add 3-minute cooldown to prevent immediate rematching on skip
  IF v_safe_reason = 'skip' THEN
    INSERT INTO public.user_skips (user_id, skipped_user_id, expires_at)
    VALUES (v_uid, v_partner_id, now() + interval '3 minutes')
    ON CONFLICT (user_id, skipped_user_id) DO UPDATE
      SET expires_at = now() + interval '3 minutes';
  END IF;

  DELETE FROM public.match_queue WHERE user_id = v_uid;

  RETURN jsonb_build_object(
    'ok', true,
    'room_id', p_room_id,
    'partner_id', v_partner_id,
    'reason', v_safe_reason
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- RPC: block_user
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.block_user(p_room_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_room public.chat_rooms%ROWTYPE;
  v_partner_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'unauthorized');
  END IF;

  SELECT *
    INTO v_room
    FROM public.chat_rooms
   WHERE id = p_room_id
     AND (user_a = v_uid OR user_b = v_uid)
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'room_not_found');
  END IF;

  v_partner_id := CASE WHEN v_room.user_a = v_uid THEN v_room.user_b ELSE v_room.user_a END;

  INSERT INTO public.user_blocks (blocker_id, blocked_id)
  VALUES (v_uid, v_partner_id)
  ON CONFLICT (blocker_id, blocked_id) DO NOTHING;

  IF v_room.status = 'active' THEN
    UPDATE public.chat_rooms
       SET status = 'ended',
           ended_by = v_uid,
           end_reason = 'block',
           ended_at = now()
     WHERE id = p_room_id;
  END IF;

  DELETE FROM public.match_queue WHERE user_id = v_uid;

  RETURN jsonb_build_object(
    'ok', true,
    'room_id', p_room_id,
    'blocked_id', v_partner_id
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- RPC: send_heartbeat
-- Updates caller presence and closes orphaned room if partner heartbeat > 45s
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.send_heartbeat(p_room_id uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_room public.chat_rooms%ROWTYPE;
  v_partner_id uuid;
  v_partner_seen timestamptz;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'unauthorized');
  END IF;

  UPDATE public.user_sessions
     SET last_seen_at = now()
   WHERE user_id = v_uid;

  UPDATE public.match_queue
     SET last_heartbeat = now()
   WHERE user_id = v_uid;

  IF p_room_id IS NOT NULL THEN
    SELECT *
      INTO v_room
      FROM public.chat_rooms
     WHERE id = p_room_id
       AND (user_a = v_uid OR user_b = v_uid);

    IF FOUND THEN
      IF v_room.status = 'ended' THEN
        RETURN jsonb_build_object(
          'ok', true,
          'room_status', 'ended',
          'end_reason', v_room.end_reason,
          'ended_by', v_room.ended_by
        );
      END IF;

      v_partner_id := CASE WHEN v_room.user_a = v_uid THEN v_room.user_b ELSE v_room.user_a END;

      SELECT last_seen_at
        INTO v_partner_seen
        FROM public.user_sessions
       WHERE user_id = v_partner_id;

      IF v_partner_seen IS NOT NULL AND v_partner_seen < now() - interval '45 seconds' THEN
        UPDATE public.chat_rooms
           SET status = 'ended',
               ended_by = v_partner_id,
               end_reason = 'disconnect',
               ended_at = now()
         WHERE id = p_room_id
           AND status = 'active';

        RETURN jsonb_build_object(
          'ok', true,
          'room_status', 'ended',
          'end_reason', 'disconnect',
          'ended_by', v_partner_id
        );
      END IF;

      RETURN jsonb_build_object('ok', true, 'room_status', 'active');
    END IF;
  END IF;

  RETURN jsonb_build_object('ok', true, 'room_status', NULL);
END;
$$;

-- ---------------------------------------------------------------------------
-- RPC: cleanup_stale_state
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cleanup_stale_state()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_expired_skips integer := 0;
  v_stale_queue integer := 0;
  v_orphaned_rooms integer := 0;
  v_deleted_messages integer := 0;
  v_deleted_rate_limits integer := 0;
BEGIN
  DELETE FROM public.user_skips
   WHERE expires_at <= now();
  GET DIAGNOSTICS v_expired_skips = ROW_COUNT;

  DELETE FROM public.match_queue
   WHERE last_heartbeat < now() - interval '25 seconds';
  GET DIAGNOSTICS v_stale_queue = ROW_COUNT;

  -- Close active rooms where either participant's heartbeat is > 45s stale
  UPDATE public.chat_rooms cr
     SET status = 'ended',
         end_reason = 'disconnect',
         ended_at = now()
   WHERE cr.status = 'active'
     AND (
       EXISTS (
         SELECT 1 FROM public.user_sessions s
          WHERE s.user_id = cr.user_a
            AND s.last_seen_at < now() - interval '45 seconds'
       )
       OR EXISTS (
         SELECT 1 FROM public.user_sessions s
          WHERE s.user_id = cr.user_b
            AND s.last_seen_at < now() - interval '45 seconds'
       )
     );
  GET DIAGNOSTICS v_orphaned_rooms = ROW_COUNT;

  -- Delete messages from non-reported ended rooms older than 7 days
  DELETE FROM public.messages m
   USING public.chat_rooms cr
   WHERE m.room_id = cr.id
     AND cr.status = 'ended'
     AND cr.ended_at < now() - interval '7 days'
     AND NOT EXISTS (
       SELECT 1 FROM public.reports r WHERE r.room_id = cr.id
     );
  GET DIAGNOSTICS v_deleted_messages = ROW_COUNT;

  -- Clean rate limit logs older than 1 hour
  DELETE FROM public.rate_limits
   WHERE created_at < now() - interval '1 hour';
  GET DIAGNOSTICS v_deleted_rate_limits = ROW_COUNT;

  RETURN jsonb_build_object(
    'expired_skips', v_expired_skips,
    'stale_queue', v_stale_queue,
    'orphaned_rooms', v_orphaned_rooms,
    'deleted_messages', v_deleted_messages,
    'deleted_rate_limits', v_deleted_rate_limits
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- Row Level Security (RLS)
-- ---------------------------------------------------------------------------
ALTER TABLE public.user_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.match_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_skips ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rate_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;

-- user_sessions
CREATE POLICY "user_sessions_select_own_or_admin"
  ON public.user_sessions FOR SELECT
  USING (auth.uid() = user_id OR public.is_admin());

CREATE POLICY "user_sessions_insert_own"
  ON public.user_sessions FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "user_sessions_update_own"
  ON public.user_sessions FOR UPDATE
  USING (auth.uid() = user_id OR public.is_admin())
  WITH CHECK (
    public.is_admin()
    OR (auth.uid() = user_id)
  );

-- match_queue (managed primarily through SECURITY DEFINER RPCs)
CREATE POLICY "match_queue_select_own_or_admin"
  ON public.match_queue FOR SELECT
  USING (auth.uid() = user_id OR public.is_admin());

CREATE POLICY "match_queue_delete_own"
  ON public.match_queue FOR DELETE
  USING (auth.uid() = user_id OR public.is_admin());

-- chat_rooms
CREATE POLICY "chat_rooms_select_member_or_admin"
  ON public.chat_rooms FOR SELECT
  USING (auth.uid() = user_a OR auth.uid() = user_b OR public.is_admin());

-- messages (users can only read messages in rooms they belong to; inserts go via /api/messages or member check)
CREATE POLICY "messages_select_member"
  ON public.messages FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.chat_rooms cr
       WHERE cr.id = messages.room_id
         AND (cr.user_a = auth.uid() OR cr.user_b = auth.uid())
    )
  );

CREATE POLICY "messages_insert_member"
  ON public.messages FOR INSERT
  WITH CHECK (
    sender_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.chat_rooms cr
       WHERE cr.id = messages.room_id
         AND cr.status = 'active'
         AND (cr.user_a = auth.uid() OR cr.user_b = auth.uid())
    )
  );

-- user_skips
CREATE POLICY "user_skips_select_own"
  ON public.user_skips FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "user_skips_insert_own"
  ON public.user_skips FOR INSERT
  WITH CHECK (auth.uid() = user_id);

-- user_blocks
CREATE POLICY "user_blocks_select_own"
  ON public.user_blocks FOR SELECT
  USING (auth.uid() = blocker_id);

CREATE POLICY "user_blocks_insert_own"
  ON public.user_blocks FOR INSERT
  WITH CHECK (auth.uid() = blocker_id);

CREATE POLICY "user_blocks_delete_own"
  ON public.user_blocks FOR DELETE
  USING (auth.uid() = blocker_id);

-- reports
CREATE POLICY "reports_insert_own"
  ON public.reports FOR INSERT
  WITH CHECK (
    auth.uid() = reporter_id
    AND EXISTS (
      SELECT 1 FROM public.chat_rooms cr
       WHERE cr.id = reports.room_id
         AND (cr.user_a = auth.uid() OR cr.user_b = auth.uid())
    )
  );

CREATE POLICY "reports_select_own_or_admin"
  ON public.reports FOR SELECT
  USING (auth.uid() = reporter_id OR public.is_admin());

CREATE POLICY "reports_update_admin"
  ON public.reports FOR UPDATE
  USING (public.is_admin());

-- rate_limits (no direct user access; managed by service role)
CREATE POLICY "rate_limits_admin_only"
  ON public.rate_limits FOR SELECT
  USING (public.is_admin());

-- admin_audit_logs
CREATE POLICY "admin_audit_logs_admin_only"
  ON public.admin_audit_logs FOR ALL
  USING (public.is_admin());

-- ---------------------------------------------------------------------------
-- Restrict RPC execution privileges
-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.cleanup_stale_state() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cleanup_stale_state() TO service_role;

GRANT EXECUTE ON FUNCTION public.join_queue_and_match(text[], boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.leave_or_skip_room(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.block_user(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.send_heartbeat(uuid) TO authenticated;

-- Prevent anonymous/authenticated clients from self-clearing bans via PostgREST
REVOKE UPDATE ON public.user_sessions FROM anon, authenticated;
GRANT UPDATE (display_alias, avatar_seed, avatar_color, interests, last_seen_at)
  ON public.user_sessions TO authenticated;

-- Admin can still read reported-room transcripts exclusively via server-side API (service_role)
