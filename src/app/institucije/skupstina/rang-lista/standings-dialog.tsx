"use client";

import { cn } from "cn";
import type { ComponentProps } from "react";
import { AssemblyDialog } from "../assembly-dialog";

export function StandingsDialog({
  className,
  ...props
}: ComponentProps<typeof AssemblyDialog>) {
  return (
    <AssemblyDialog
      {...props}
      className={cn(
        "assembly-standings-dialog assembly-seat-ranking",
        className,
      )}
    />
  );
}
