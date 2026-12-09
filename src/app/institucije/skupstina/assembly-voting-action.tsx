"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogTrigger } from "@/components/ui/dialog";
import {
  assemblyVotingPanelHref,
  type AssemblyVotingPanel,
} from "@/lib/assembly-voting-panel";

import { StandingsDialog } from "./rang-lista/standings-dialog";

const panelOrigin = process.env.NEXT_PUBLIC_ASSEMBLY_VOTING_ORIGIN;

export function AssemblyVotingAction({
  target,
  getTarget,
  fallback,
  fallbackLabel,
  label,
  children,
  className,
  variant = "outline",
  size,
  theme,
  onCoveredChange,
}: {
  target: AssemblyVotingPanel;
  getTarget?: () => AssemblyVotingPanel;
  fallback: string;
  fallbackLabel?: string;
  label: string;
  children: ReactNode;
  className?: string;
  variant?: "default" | "outline";
  size?: "sm";
  theme?: "light";
  onCoveredChange?: (covered: boolean) => void;
}) {
  const [panel, setPanel] = useState<{
    href: string;
    open: boolean;
  }>();

  const [height, setHeight] = useState<number>();
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    if (!panel?.open) return;
    const origin = new URL(panel.href).origin;
    function resize(event: MessageEvent) {
      const iframe = frame.current;
      if (
        !iframe ||
        event.source !== iframe.contentWindow ||
        event.origin !== origin
      )
        return;
      const height = event.data?.height;
      if (
        event.data?.type === "assembly-voting-height" &&
        Number.isFinite(height) &&
        height > 0
      )
        setHeight(Math.ceil(height));
    }
    window.addEventListener("message", resize);
    // Older or locally hosted panels may not report their height.
    const fallback = window.setTimeout(
      () => setHeight((value) => value ?? window.innerHeight * 0.65),
      5000,
    );
    return () => {
      window.clearTimeout(fallback);
      window.removeEventListener("message", resize);
    };
  }, [panel]);

  if (!panelOrigin)
    return (
      <a
        className={buttonVariants({ variant, size, className })}
        data-theme={theme}
        href={fallback}
        title={label + " на главном сајту"}
      >
        {fallbackLabel ?? children}
      </a>
    );

  const origin = panelOrigin;
  return (
    <Dialog
      open={panel?.open ?? false}
      onOpenChange={(open) => {
        if (open) {
          setHeight(undefined);
          onCoveredChange?.(true);
          setPanel({
            open: true,
            href: assemblyVotingPanelHref(origin, getTarget?.() ?? target),
          });
        } else {
          setPanel((value) => value && { ...value, open: false });
        }
      }}
      onOpenChangeComplete={(open) => {
        if (!open) {
          setPanel(undefined);
          onCoveredChange?.(false);
        }
      }}
    >
      <DialogTrigger
        render={
          <Button
            className={className}
            variant={variant}
            size={size}
            data-theme={theme}
          />
        }
      >
        {children}
      </DialogTrigger>
      {panel && (
        <StandingsDialog
          title={label}
          initialFocus="content"
          data-theme="light"
        >
          {!height && <p role="status">Учитавање…</p>}
          <iframe
            ref={frame}
            className="min-h-0 w-full border-0"
            style={{
              height: height ?? 1,
              visibility: height ? "visible" : "hidden",
              colorScheme: "light",
            }}
            src={panel.href}
            title={label}
          />
          <a
            className="text-link"
            href={panel.href}
            target="_blank"
            rel="noopener"
          >
            Отвори у новој картици
          </a>
        </StandingsDialog>
      )}
    </Dialog>
  );
}
