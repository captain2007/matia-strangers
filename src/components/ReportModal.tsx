"use client";

import * as React from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Flag, X } from "lucide-react";
import { REPORT_REASONS, type ReportReason } from "@/types/database";

interface ReportModalProps {
  open: boolean;
  partnerAlias: string;
  submitting: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (reason: ReportReason, details: string) => Promise<void>;
}

export function ReportModal({
  open,
  partnerAlias,
  submitting,
  error,
  onClose,
  onSubmit,
}: ReportModalProps) {
  const [reason, setReason] = React.useState<ReportReason>("Harassment");
  const [details, setDetails] = React.useState("");

  React.useEffect(() => {
    if (open) {
      setReason("Harassment");
      setDetails("");
    }
  }, [open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSubmit(reason, details);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 6 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-line bg-surface p-5 shadow-xl"
            role="dialog"
            aria-modal="true"
            aria-labelledby="report-dialog-title"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-danger/10 text-danger">
                  <Flag className="h-4 w-4" />
                </span>
                <div>
                  <h2 id="report-dialog-title" className="text-base font-semibold text-ink">
                    Report {partnerAlias}
                  </h2>
                  <p className="text-xs text-ink-muted">
                    This ends the chat and flags the conversation for review.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close report dialog"
                className="rounded-lg p-1 text-ink-subtle hover:bg-surface-elevated hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <fieldset className="space-y-2">
                <legend className="text-xs font-medium text-ink-muted">Reason</legend>
                <div className="grid grid-cols-1 gap-1.5">
                  {REPORT_REASONS.map((option) => (
                    <label
                      key={option}
                      className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2 text-sm transition-colors ${
                        reason === option
                          ? "border-danger/60 bg-danger/5 text-ink"
                          : "border-line bg-canvas/40 text-ink-muted hover:bg-surface-elevated"
                      }`}
                    >
                      <input
                        type="radio"
                        name="report-reason"
                        value={option}
                        checked={reason === option}
                        onChange={() => setReason(option)}
                        className="accent-danger"
                      />
                      <span>{option}</span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <div className="space-y-1.5">
                <label htmlFor="report-details" className="text-xs font-medium text-ink-muted">
                  Additional context <span className="font-normal text-ink-subtle">(optional)</span>
                </label>
                <textarea
                  id="report-details"
                  value={details}
                  onChange={(e) => setDetails(e.target.value)}
                  maxLength={1000}
                  rows={3}
                  placeholder="Briefly describe what happened..."
                  className="w-full resize-none rounded-xl border border-line bg-canvas/40 px-3 py-2 text-sm text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
                />
              </div>

              {error && (
                <p className="rounded-xl border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger">
                  {error}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={submitting}
                  className="rounded-xl border border-line px-3.5 py-2 text-sm font-medium text-ink-muted transition-colors hover:bg-surface-elevated hover:text-ink"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-xl bg-danger px-4 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-60"
                >
                  {submitting ? "Submitting..." : "Submit Report"}
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
