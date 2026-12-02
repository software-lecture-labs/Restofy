"use client";

import { useTranslations } from "next-intl";
import { useEffect, useEffectEvent, useState } from "react";
import { ActionButton } from "@/shared/components/ui/action-button";
import { Dialog } from "@/shared/components/ui/dialog";
import { LineIcon } from "@/shared/components/ui/line-icon";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { useProblemText } from "@/shared/hooks/use-problem-text";
import type { Problem } from "@/shared/lib/api";
import { saveFile } from "@/shared/lib/browser/save-file";
import type { QrCode } from "../model/qr-code";

const down = ["M12 4v11", "M7.5 11 12 15.5 16.5 11", "M5 20h14"];
const imageBox = "mx-auto mt-2 mb-3.5 block aspect-square w-[210px] max-w-full rounded-[18px]";

type QrPreviewProps = Readonly<{
  title: string;
  code: QrCode;
  fileName: string;
  read: () => Promise<Readonly<{ file: Blob } | { problem: Problem }>>;
  onClose: () => void;
}>;

type Image = Readonly<{ file: Blob; url: string } | { problem: Problem }>;

/** Shows the QR code of a table as it is printed, and saves it from there without reading it again. */
export function QrPreview({ title, code, fileName, read, onClose }: QrPreviewProps) {
  const t = useTranslations("tables.qrDialog");
  const problemText = useProblemText();
  const [image, setImage] = useState<Image | null>(null);
  const readOnce = useEffectEvent(read);

  useEffect(() => {
    let url: string | undefined;
    let closed = false;
    void readOnce().then((result) => {
      if (closed) return;
      if ("problem" in result) return setImage(result);
      url = URL.createObjectURL(result.file);
      setImage({ file: result.file, url });
    });
    return () => {
      closed = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, []);

  let preview;
  if (image === null) {
    preview = (
      <>
        <Skeleton className={imageBox} />
        <output className="sr-only">{t("loading")}</output>
      </>
    );
  } else if ("problem" in image) {
    preview = (
      <p role="alert" className="my-3.5 rounded-2xl bg-surface-muted p-3.5">
        {problemText(image.problem)}
      </p>
    );
  } else {
    // A file read with the session cannot go through the image optimiser of the framework.
    // eslint-disable-next-line @next/next/no-img-element
    preview = <img src={image.url} alt={t("image", { table: title })} className={`${imageBox} bg-white p-4`} />;
  }

  return (
    <Dialog title={title} onClose={onClose}>
      <p className="text-fg-muted">{t(code.status)}</p>
      {preview}
      <div className="mt-2 flex gap-2 *:min-h-12 *:flex-1">
        <ActionButton onClick={onClose}>{t("close")}</ActionButton>
        {image !== null && "file" in image && (
          <ActionButton look="primary" onClick={() => saveFile(image.file, fileName)}>
            <LineIcon paths={down} className="size-5 shrink-0" />
            {t("download")}
          </ActionButton>
        )}
      </div>
    </Dialog>
  );
}
