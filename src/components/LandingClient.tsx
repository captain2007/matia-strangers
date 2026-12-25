"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, ShieldCheck, Sparkles, Zap } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { OnlineCounter } from "@/components/OnlineCounter";
import { InterestTagInput } from "@/components/InterestTagInput";
import { createClient } from "@/lib/supabase/client";
import { normalizeInterests } from "@/lib/interests";

const INTERESTS_STORAGE_KEY = "matia_interests_v1";

export function LandingClient() {
  const router = useRouter();
  const prefersReducedMotion = useReducedMotion();
  const [interests, setInterests] = React.useState<string[]>([]);
  const [starting, setStarting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    try {
      const saved = sessionStorage.getItem(INTERESTS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          setInterests(normalizeInterests(parsed.filter((x) => typeof x === "string")));
        }
      }
    } catch {
      // Ignore storage access errors
    }
  }, []);

  const handleInterestsChange = (next: string[]) => {
    const cleaned = normalizeInterests(next);
    setInterests(cleaned);
    try {
      sessionStorage.setItem(INTERESTS_STORAGE_KEY, JSON.stringify(cleaned));
    } catch {
      // Ignore storage access errors
    }
  };

  const handleStartChatting = async () => {
    if (starting) return;
    setStarting(true);
    setError(null);

    try {
      const supabase = createClient();

      // Reuse existing anonymous session to avoid hitting 30/hr/IP signup limits
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) {
        const { error: signInError } = await supabase.auth.signInAnonymously();
        if (signInError) {
          setError(
            signInError.message || "Could not start an anonymous session. Please try again."
          );
          setStarting(false);
          return;
        }
      }

      // Sync temporary profile & interests
      const res = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ interests }),
      });

      if (!res.ok) {
        const payload = (await res.json().catch(() => ({}))) as { error?: string };
        setError(payload.error || "Unable to initialize your chat session.");
        setStarting(false);
        return;
      }

      router.push("/chat");
    } catch {
      setError("Network error while starting chat. Please check your connection.");
      setStarting(false);
    }
  };

  const enterProps = prefersReducedMotion
    ? {}
    : {
        initial: { opacity: 0, y: 12 },
        animate: { opacity: 1, y: 0 },
        transition: { duration: 0.4, ease: [0.22, 1, 0.36, 1] },
      };

  return (
    <div className="relative flex min-h-dvh flex-col overflow-x-clip bg-canvas">
      {/* Subtle architectural background grid */}
      <div
        aria-hidden="true"
        className="subtle-grid pointer-events-none fixed inset-0 opacity-40 [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_75%)]"
      />

      {/* Minimal Header */}
      <header className="relative z-10 mx-auto flex w-full max-w-5xl items-center justify-between px-5 py-5 sm:px-8">
        <Link href="/" className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-lg">
          <span className="inline-flex flex-col items-start leading-tight"><BrandLogo size="lg" /><span className="mt-0.5 pl-12 text-[11px] font-medium tracking-wide text-ink-subtle">read matia in reverse</span></span>
        </Link>
        <div className="flex items-center gap-3">
          <ThemeToggle />
        </div>
      </header>

      {/* Main Hero */}
      <main className="relative z-10 mx-auto flex w-full max-w-2xl flex-1 flex-col items-center justify-center px-5 pb-16 pt-6 text-center sm:px-8 sm:pt-10">
        <motion.div {...enterProps} className="flex w-full flex-col items-center">
          <div className="mb-6 sm:mb-7">
            <OnlineCounter />
          </div>

          <h1 className="text-balance text-4xl font-semibold tracking-tight text-ink sm:text-6xl sm:leading-[1.06]">
            Meet someone new,{" "}
            <span className="text-accent">completely anonymous.</span>
          </h1>

          <p className="mt-4 max-w-lg text-pretty text-base leading-relaxed text-ink-muted sm:mt-5 sm:text-lg">
            One-on-one text conversations with real people anywhere in the world.
            No accounts, no profiles, no clutter.
          </p>

          {/* Interactive Entry Card */}
          <div className="mt-8 w-full max-w-md rounded-3xl border border-line bg-surface/90 p-5 shadow-sm backdrop-blur-md sm:mt-10 sm:p-6">
            <InterestTagInput
              value={interests}
              onChange={handleInterestsChange}
              disabled={starting}
            />

            {error && (
              <p
                role="alert"
                className="mt-3 rounded-xl border border-danger/30 bg-danger/10 px-3 py-2 text-left text-xs text-danger"
              >
                {error}
              </p>
            )}

            <button
              type="button"
              onClick={handleStartChatting}
              disabled={starting}
              className="group mt-5 inline-flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-accent px-6 text-sm font-semibold text-accent-ink transition-colors hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:opacity-65 sm:text-base"
            >
              <span>{starting ? "Entering lobby..." : "Start Chatting"}</span>
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </button>
          </div>

          {/* Quiet Value Highlights */}
          <div className="mt-9 grid w-full max-w-lg grid-cols-3 gap-3 text-center">
            <div className="flex flex-col items-center gap-1.5 rounded-2xl px-2 py-2">
              <Zap className="h-4 w-4 text-accent" strokeWidth={1.75} />
              <span className="text-xs font-medium text-ink">Instant match</span>
            </div>
            <div className="flex flex-col items-center gap-1.5 rounded-2xl px-2 py-2">
              <Sparkles className="h-4 w-4 text-accent" strokeWidth={1.75} />
              <span className="text-xs font-medium text-ink">Shared topics</span>
            </div>
            <div className="flex flex-col items-center gap-1.5 rounded-2xl px-2 py-2">
              <ShieldCheck className="h-4 w-4 text-accent" strokeWidth={1.75} />
              <span className="text-xs font-medium text-ink">Safe &amp; moderated</span>
            </div>
          </div>
        </motion.div>
      </main>

      {/* Minimal Footer */}
      <footer className="relative z-10 mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-4 border-t border-line/70 px-5 py-5 text-xs text-ink-subtle sm:px-8">
        <span>© {new Date().getFullYear()} Matia Strangers</span>
        <nav className="flex items-center gap-5" aria-label="Footer links">
          <Link href="/privacy" className="transition-colors hover:text-ink">
            Privacy
          </Link>
          <Link href="/terms" className="transition-colors hover:text-ink">
            Terms
          </Link>
        </nav>
      </footer>
    </div>
  );
}

