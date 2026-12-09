"use client";

import { useState, type ReactNode } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  assemblyVotingPanelHref,
  type AssemblyVotingPanel,
} from "@/lib/assembly-voting-panel";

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
        <DialogContent
          className="flex max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-2xl flex-col gap-3"
          initialFocus="content"
        >
          <DialogTitle className="pe-8">{label}</DialogTitle>
          <iframe
            className="min-h-0 w-full border-0"
            style={{ height: "min(34rem, calc(100dvh - 8rem))" }}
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
        </DialogContent>
      )}
    </Dialog>
  );
}
