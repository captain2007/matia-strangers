"use client";

import * as React from "react";
import { Plus, X } from "lucide-react";
import { MAX_INTERESTS, MAX_INTEREST_LENGTH, normalizeInterest } from "@/lib/interests";

interface InterestTagInputProps {
  value: string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
}

const SUGGESTIONS = ["music", "movies", "travel", "gaming", "books", "tech"];

export function InterestTagInput({
  value,
  onChange,
  disabled = false,
}: InterestTagInputProps) {
  const [draft, setDraft] = React.useState("");
  const inputRef = React.useRef<HTMLInputElement>(null);

  const addTag = (raw: string) => {
    const cleaned = normalizeInterest(raw);
    if (!cleaned) return;
    if (value.includes(cleaned)) {
      setDraft("");
      return;
    }
    if (value.length >= MAX_INTERESTS) return;
    onChange([...value, cleaned]);
    setDraft("");
  };

  const removeTag = (tag: string) => {
    onChange(value.filter((t) => t !== tag));
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      addTag(draft);
    } else if (e.key === "Backspace" && !draft && value.length > 0) {
      const last = value[value.length - 1];
      if (last) removeTag(last);
    }
  };

  return (
    <div className="w-full space-y-2.5 text-left">
      <div className="flex items-center justify-between text-xs text-ink-muted">
        <label htmlFor="interest-input" className="font-medium">
          Shared interests <span className="font-normal text-ink-subtle">(optional)</span>
        </label>
        <span className="font-mono tabular-nums text-ink-subtle">
          {value.length}/{MAX_INTERESTS}
        </span>
      </div>

      <div
        onClick={() => inputRef.current?.focus()}
        className="flex min-h-[48px] flex-wrap items-center gap-1.5 rounded-2xl border border-line bg-surface px-3 py-2 transition-colors focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/20"
      >
        {value.map((tag) => (
          <span
            key={tag}
            className="inline-flex items-center gap-1 rounded-full bg-surface-elevated px-2.5 py-1 text-xs font-medium text-ink"
          >
            {tag}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                removeTag(tag);
              }}
              disabled={disabled}
              aria-label={`Remove ${tag}`}
              className="rounded-full p-0.5 text-ink-subtle hover:bg-line/60 hover:text-ink"
            >
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}

        {value.length < MAX_INTERESTS && (
          <div className="flex flex-1 min-w-[140px] items-center gap-1">
            <input
              ref={inputRef}
              id="interest-input"
              type="text"
              value={draft}
              disabled={disabled}
              maxLength={MAX_INTEREST_LENGTH}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                value.length === 0 ? "Add up to 5 topics (e.g. music, travel)..." : "Add another..."
              }
              className="w-full bg-transparent text-sm text-ink placeholder:text-ink-subtle focus:outline-none"
            />
            {draft.trim() && (
              <button
                type="button"
                onClick={() => addTag(draft)}
                aria-label="Add interest tag"
                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-ink text-canvas transition-opacity hover:opacity-85"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}
      </div>

      {value.length < MAX_INTERESTS && (
        <div className="flex flex-wrap items-center gap-1.5">
          {SUGGESTIONS.filter((s) => !value.includes(s)).slice(0, 5).map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              disabled={disabled}
              onClick={() => addTag(suggestion)}
              className="rounded-full border border-line bg-surface/60 px-2.5 py-0.5 text-[11px] text-ink-muted transition-colors hover:border-accent/50 hover:text-ink"
            >
              + {suggestion}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
