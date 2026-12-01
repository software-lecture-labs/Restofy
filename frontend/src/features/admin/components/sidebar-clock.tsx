"use client";

import { useSyncExternalStore } from "react";
import { useFormatter } from "next-intl";
import { FlipTile } from "./flip-tile";

const MINUTE = 60_000;

function everySecond(onChange: () => void) {
  const timer = setInterval(onChange, 1000);
  return () => clearInterval(timer);
}

const currentMinute = () => Math.floor(Date.now() / MINUTE);
const unknownOnServer = () => null;

/** The time on a flip clock and the day. The server cannot know the minute, so it starts empty. */
export function SidebarClock() {
  const format = useFormatter();
  const minute = useSyncExternalStore(everySecond, currentMinute, unknownOnServer);
  const now = minute === null ? null : new Date(minute * MINUTE);
  const time = now ? format.dateTime(now, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }) : "";
  const [hours, minutes] = time.split(":");
  const date = now ? format.dateTime(now, { weekday: "long", day: "numeric", month: "long" }) : "";
  const weekday = now ? format.dateTime(now, { weekday: "long" }) : "";

  return (
    <div className="mx-4 hidden h-14 shrink-0 rounded-2xl border border-line bg-linear-to-b from-surface-muted/50 to-surface-muted p-1.5 pe-2 shadow-panel ring-1 ring-surface ring-inset lg:[@media(min-height:46rem)]:block">
      {now ? (
        <time dateTime={now.toISOString()} className="flex h-full items-center gap-2">
          <span className="sr-only">{time}</span>
          <span className="sr-only">{date}</span>
          <span aria-hidden="true" className="flex h-full shrink-0 grow items-center justify-center gap-1 rounded-xl bg-surface px-2 shadow-sm">
            <FlipTile value={hours} />
            <span className="flex translate-y-0.5 flex-col gap-1.5">
              <span className="size-1 rounded-full bg-brand" />
              <span className="size-1 rounded-full bg-brand" />
            </span>
            <FlipTile value={minutes} />
          </span>
          <span className="h-6 w-px shrink-0 bg-line" />
          {/* The key is the word, so at midnight only the words that change turn over. */}
          <span
            aria-hidden="true"
            className={`flex grow flex-wrap justify-center gap-x-1 leading-5 font-semibold tracking-tight perspective-normal ${date.length > 16 ? "text-sm" : "text-base"}`}
          >
            {date.split(" ").map((word, index) => (
              <span
                key={`${index} ${word}`}
                className={`flip-word ${word.startsWith(weekday) ? "font-normal" : ""}`}
                style={{ animationDelay: `${index * 90}ms` }}
              >
                {word}
              </span>
            ))}
          </span>
        </time>
      ) : null}
    </div>
  );
}
