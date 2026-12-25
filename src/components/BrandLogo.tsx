import * as React from "react";

interface BrandLogoProps {
  className?: string;
  showWordmark?: boolean;
  size?: "sm" | "md" | "lg";
}

export function BrandLogo({
  className = "",
  showWordmark = true,
  size = "md",
}: BrandLogoProps) {
  const iconDim = size === "sm" ? 24 : size === "lg" ? 40 : 30;
  const textClass =
    size === "sm"
      ? "text-sm font-semibold tracking-tight"
      : size === "lg"
      ? "text-xl font-semibold tracking-tight"
      : "text-base font-semibold tracking-tight";

  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <svg
        width={iconDim}
        height={iconDim}
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        {/* Outer rounded geometric frame */}
        <rect
          x="1.5"
          y="1.5"
          width="33"
          height="33"
          rx="10"
          className="fill-surface stroke-line"
          strokeWidth="1.5"
        />
        {/* Left intersecting arc — Stranger A */}
        <path
          d="M9 22.5V15.5C9 12.4624 11.4624 10 14.5 10H18"
          className="stroke-ink"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        {/* Right intersecting arc — Stranger B */}
        <path
          d="M27 13.5V20.5C27 23.5376 24.5376 26 21.5 26H18"
          className="stroke-accent"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        {/* Central connection node */}
        <path
          d="M18 14.2L21.8 18L18 21.8L14.2 18L18 14.2Z"
          className="fill-accent"
        />
      </svg>
      {showWordmark && (
        <span className={`${textClass} text-ink`}>
          <span className="inline-flex flex-col leading-none"><span>matia</span><span className="mt-0.5 text-[10px] font-normal tracking-wide text-ink-subtle">read in reverse</span></span> <span className="font-normal text-ink-muted">Strangers</span>
        </span>
      )}
    </span>
  );
}
