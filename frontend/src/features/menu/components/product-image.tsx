"use client";

import { useState } from "react";
import { useMenuText } from "../i18n/use-menu-text";
import { safeImageUrl } from "../model/format";

type ProductImageProps = Readonly<{
  url: string | null;
  name: string;
  className?: string;
  priority?: boolean;
  dimmed?: boolean;
}>;

/**
 * The product photo, or a plain tile when there is none (or it fails to load). Only https photos are shown. A plain img is
 * used because the photo hosts are not known to the app's image optimizer configuration.
 */
export function ProductImage({ url, name, className = "", priority = false, dimmed = false }: ProductImageProps) {
  const t = useMenuText();
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const safe = safeImageUrl(url);

  if (!safe || failedUrl === safe) {
    return (
      <div
        role="img"
        aria-label={t("card.noImage")}
        className={`grid place-items-center bg-surface-muted text-fg-muted ${className}`}
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className="size-8" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 3v7a3 3 0 0 0 3 3v8M7 3v6M10 3v7a3 3 0 0 1-3 3M17 3c-2 1.5-3 4-3 7 0 2 1 3 3 3v8" />
        </svg>
      </div>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element -- photo hosts are not configured for next/image (shared config is out of scope)
    <img
      src={safe}
      alt={name}
      loading={priority ? "eager" : "lazy"}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailedUrl(safe)}
      className={`object-cover ${dimmed ? "opacity-60 grayscale" : ""} ${className}`}
    />
  );
}
