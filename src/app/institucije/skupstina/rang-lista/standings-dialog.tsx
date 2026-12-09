"use client";

import { X } from "lucide-react";
import { cn } from "cn";
import type { ComponentProps } from "react";
import { Button } from "@/components/ui/button";
import {
  DialogClose,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";

export function StandingsDialog({
  title,
  className,
  children,
  ...props
}: Omit<ComponentProps<typeof DialogContent>, "title" | "showCloseButton"> & {
  title: string;
}) {
  return (
    <DialogContent
      {...props}
      className={cn(
        "assembly-standings-dialog assembly-seat-ranking",
        className,
      )}
      showCloseButton={false}
    >
      <div className="assembly-seat-ranking-header">
        <DialogTitle>{title}</DialogTitle>
        <DialogClose
          render={
            <Button
              className="assembly-panel-action"
              variant="ghost"
              size="icon-sm"
              aria-label="Затвори"
            />
          }
        >
          <X aria-hidden="true" />
        </DialogClose>
      </div>
      {children}
    </DialogContent>
  );
}
