"use client";

import { useState } from "react";
import "../styles/flip.css";

type HalfProps = Readonly<{ value: string; lower?: boolean; className?: string }>;

function Half({ value, lower = false, className = "" }: HalfProps) {
  return (
    <span
      className={`absolute inset-x-0 h-4 overflow-hidden bg-surface ${lower ? "bottom-0" : "top-0"} ${className}`}
    >
      <span className={`block h-8 leading-8 ${lower ? "-mt-4" : ""}`}>{value}</span>
    </span>
  );
}

/** Two digits on a split flap that turns over when they change. */
export function FlipTile({ value }: Readonly<{ value: string }>) {
  const [shown, setShown] = useState({ value, previous: value });
  if (shown.value !== value) setShown({ value, previous: shown.value });
  const { previous } = shown;

  return (
    <span className="relative block h-8 w-7 shrink-0 text-center text-2xl font-bold tabular-nums perspective-normal">
      <Half value={value} />
      <Half value={previous} lower />
      {previous === value ? null : (
        <span key={value}>
          <Half value={previous} className="flip-upper" />
          <Half value={value} lower className="flip-lower" />
        </span>
      )}
    </span>
  );
}
