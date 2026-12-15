"use client";
import { useEffect, useRef, useState } from "react";
import { Download, Files, Share2 } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import type { ArticleCards } from "@/lib/article-card";

export function ShareSeries({
  cards,
  name,
}: {
  cards: ArticleCards;
  name: string;
}) {
  const [progress, setProgress] = useState<number | null>(null);
  const [bundle, setBundle] = useState<{ url: string; files: File[] } | null>(
    null,
  );
  const [error, setError] = useState("");
  const active = useRef(false);
  const archive = useRef("");
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      if (archive.current) URL.revokeObjectURL(archive.current);
    };
  }, []);
  async function prepare() {
    setProgress(0);
    setError("");
    try {
      const { zipSync } = await import("fflate");
      const entries: Record<string, Uint8Array> = {};
      const files: File[] = [];
      for (let i = 0; i < cards.count; i++) {
        if (!active.current) return;
        const blob = await cards.render(i);
        const filename = name + "-" + String(i + 1).padStart(2, "0") + ".png";
        entries[filename] = new Uint8Array(await blob.arrayBuffer());
        files.push(new File([blob], filename, { type: "image/png" }));
        if (!active.current) return;
        setProgress(i + 1);
      }
      const zip = zipSync(entries, { level: 0 });
      archive.current = URL.createObjectURL(
        new Blob([zip], { type: "application/zip" }),
      );
      setBundle({ files, url: archive.current });
    } catch {
      setError("Припрема није успела. Преузмите слике појединачно.");
    } finally {
      setProgress(null);
    }
  }
  async function share(files: File[]) {
    try {
      await navigator.share({ files });
    } catch (e) {
      if ((e as Error).name !== "AbortError")
        setError("Преузмите све слике као ZIP.");
    }
  }
  return (
    <div className="share-actions">
      {bundle ? (
        <>
          {typeof navigator.share === "function" &&
            navigator.canShare?.({ files: bundle.files }) && (
              <Button size="sm" onClick={() => share(bundle.files)}>
                <Share2 />
                Подели све
              </Button>
            )}
          <a
            href={bundle.url}
            download={name + ".zip"}
            className={buttonVariants({ size: "sm", variant: "outline" })}
          >
            <Download />
            Преузми ZIP
          </a>
        </>
      ) : (
        <Button
          size="sm"
          variant="outline"
          disabled={progress !== null}
          onClick={prepare}
        >
          <Files />
          {progress === null
            ? "Припреми све слике"
            : "Припрема " + progress + " / " + cards.count}
        </Button>
      )}
      {error && <span role="status">{error}</span>}
    </div>
  );
}
