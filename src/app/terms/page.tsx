import Link from "next/link";
import { BrandLogo } from "@/components/BrandLogo";
import { ThemeToggle } from "@/components/ThemeToggle";

export const metadata = {
  title: "Terms of Service — Matia Strangers",
};

export default function TermsPage() {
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
            Terms of Service
          </h1>
          <p className="text-xs text-ink-subtle">Effective December 25, 2026</p>
        </div>

        <section className="space-y-3 text-sm leading-relaxed text-ink-muted">
          <h2 className="text-base font-semibold text-ink">1. Respectful Conduct</h2>
          <p>
            Matia Strangers is an international space for spontaneous conversation.
            Harassment, hate speech, spam, phishing links, illegal content, and
            any form of exploitation or underage endangerment are strictly
            prohibited.
          </p>
        </section>

        <section className="space-y-3 text-sm leading-relaxed text-ink-muted">
          <h2 className="text-base font-semibold text-ink">2. Automated Safety &amp; Enforcement</h2>
          <p>
            To keep conversations healthy, we enforce server-side rate limits,
            plain-text rendering, duplicate-spam checks, and configurable link
            filtering. Sessions receiving multiple independent open reports within
            24 hours may be automatically suspended pending moderator review.
          </p>
        </section>

        <section className="space-y-3 text-sm leading-relaxed text-ink-muted">
          <h2 className="text-base font-semibold text-ink">3. Personal Information</h2>
          <p>
            Avoid sharing private personal details such as home addresses,
            passwords, financial information, or government identification with
            strangers. You are responsible for what you choose to share.
          </p>
        </section>

        <section className="space-y-3 text-sm leading-relaxed text-ink-muted">
          <h2 className="text-base font-semibold text-ink">4. Availability</h2>
          <p>
            The service is provided as-is without warranties of uninterrupted
            availability. We reserve the right to restrict or terminate access
            for accounts or sessions that violate these terms.
          </p>
        </section>
      </main>
    </div>
  );
}
