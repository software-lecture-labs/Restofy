"use client";

import type { ReactNode } from "react";
import { useCountUp } from "@/shared/hooks/use-count-up";

interface Stat {
  key: string;
  label: string;
  value: number;
  /** A sign in front of the label, such as the dot of a state. */
  marker?: ReactNode;
}

type StatListProps = Readonly<{ label: string; stats: readonly Stat[]; animate?: boolean }>;

/** A row of counts above a list. */
export function StatList({ label, stats, animate = false }: StatListProps) {
  return (
    <fieldset aria-label={label} className="min-w-0">
      <dl className="flex flex-wrap gap-2">
        {stats.map((stat) => (
          <div
            key={stat.key}
            className="flex flex-1 items-center justify-between gap-2 rounded-2xl border border-line px-3.5 py-2.5 max-[760px]:basis-[26%] max-[760px]:gap-1.5 max-[760px]:px-2 max-[760px]:py-2"
          >
            <dt className="flex items-center gap-2 text-sm text-fg-muted max-[760px]:gap-1.5">
              {stat.marker}
              {stat.label}
            </dt>
            <dd className="text-2xl leading-[1.1] font-bold tabular-nums max-[760px]:text-xl">
              <Count value={stat.value} animate={animate} />
            </dd>
          </div>
        ))}
      </dl>
    </fieldset>
  );
}

function Count({ value, animate }: Readonly<{ value: number; animate: boolean }>) {
  return useCountUp(value, animate);
}
