"use client";

import type { ComponentProps } from "react";
import { X } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";

export function AssemblyDialog({
  title,
  description,
  className,
  children,
  ...props
}: Omit<ComponentProps<typeof DialogContent>, "title" | "showCloseButton"> & {
  title: string;
  description?: string;
}) {
  return (
    <DialogContent
      {...props}
      className={cn("assembly-dialog", className)}
      showCloseButton={false}
    >
      <div className="assembly-dialog-header">
        <div className="assembly-dialog-heading">
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </div>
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
