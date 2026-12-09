"use client";

import { useEffect, useState, type RefObject } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { AssemblyWelcomeNotice as Notice } from "@/lib/assembly-welcome-notice";

const dismissalKey = "assembly-welcome-notice";
let dismissedNoticeId: string | undefined;

export function AssemblyWelcomeNotice({
  notice,
  returnFocus,
}: {
  notice: Notice;
  returnFocus: RefObject<HTMLCanvasElement | null>;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (dismissedNoticeId === notice.id) return;
    try {
      if (sessionStorage.getItem(dismissalKey) === notice.id) return;
    } catch {
      // Keep dismissals in memory when browser storage is unavailable.
    }
    // The chamber must enter the browser's top layer first.
    const frame = requestAnimationFrame(() => setOpen(true));
    return () => cancelAnimationFrame(frame);
  }, [notice.id]);

  return (
    <Dialog
      open={open}
      onOpenChange={(next, details) => {
        if (!next && details.reason !== "parent-close") {
          dismissedNoticeId = notice.id;
          try {
            sessionStorage.setItem(dismissalKey, notice.id);
          } catch {
            // The in-memory dismissal still applies.
          }
        }
        setOpen(next);
      }}
    >
      <DialogContent
        initialFocus="content"
        finalFocus={() => returnFocus.current}
      >
        <DialogHeader>
          <DialogTitle className="[overflow-wrap:anywhere]">
            {notice.title}
          </DialogTitle>
          <DialogDescription className="whitespace-pre-line [overflow-wrap:anywhere]">
            {notice.body}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose render={<Button />}>Настави у Скупштину</DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
