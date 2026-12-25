import Link from "next/link";
import { BrandLogo } from "@/components/BrandLogo";
import { ThemeToggle } from "@/components/ThemeToggle";

export const metadata = {
  title: "Privacy Policy — Matia Strangers",
};

export default function PrivacyPage() {
  return (
    <div className="min-h-dvh bg-canvas text-ink">
      <header className="mx-auto flex max-w-3xl items-center justify-between px-5 py-5 sm:px-8">
        <Link href="/">
          <BrandLogo size="sm" />
        </Link>
        <ThemeToggle />
      </header>

      <main className="mx-auto max-w-3xl space-y-6 px-5 pb-16 pt-6 sm:px-8">
        <div className="space-y-2 border-b border-line pb-5">
          <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            Privacy Policy
          </h1>
          <p className="text-xs text-ink-subtle">Effective December 25, 2026</p>
        </div>

        <section className="space-y-3 text-sm leading-relaxed text-ink-muted">
          <h2 className="text-base font-semibold text-ink">1. Anonymous Sessions</h2>
          <p>
            Matia Strangers does not require an email address, phone number, or
            social account to chat. When you start chatting, we create a temporary
            anonymous session identifier and a randomly generated display alias
            (such as &ldquo;Amber Fox&rdquo;).
          </p>
        </section>

        <section className="space-y-3 text-sm leading-relaxed text-ink-muted">
          <h2 className="text-base font-semibold text-ink">2. Data Retention</h2>
          <p>
            Messages are stored solely to deliver real-time conversations and
            support safety reporting. Messages from non-reported conversations
            that have ended are automatically purged after 7 days. Typing
            indicators are ephemeral and never written to the database.
          </p>
        </section>

        <section className="space-y-3 text-sm leading-relaxed text-ink-muted">
          <h2 className="text-base font-semibold text-ink">3. Reported Conversations</h2>
          <p>
            If a user submits a safety report, moderators may inspect the
            transcript of that specific reported conversation only. Every
            inspection is recorded in an internal audit log. Unreported private
            conversations are never inspected.
          </p>
        </section>

        <section className="space-y-3 text-sm leading-relaxed text-ink-muted">
          <h2 className="text-base font-semibold text-ink">4. Interest Tags &amp; Cookies</h2>
          <p>
            Optional interest tags are stored in your browser session storage and
            synced to your temporary profile solely for matching. Essential
            session cookies keep your anonymous authentication state active across
            reloads.
          </p>
        </section>
      </main>
    </div>
  );
}
