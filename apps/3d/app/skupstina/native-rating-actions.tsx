"use client";

import { Flag, Vote } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { RatingChoices } from "@/app/institucije/skupstina/member-rating";
import {
  useVotingOpen,
  reportFullWindow,
} from "@/app/institucije/skupstina/use-voting-hours";
import { assemblyRatingPath } from "../../../../convex/ratingContract";
import { prepareVoterIdentity, voterCredentialStore } from "./voter-identity";

const site = process.env.NEXT_PUBLIC_CONVEX_SITE_URL;
const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
const endpoint = site ? new URL(assemblyRatingPath, site) : null;

function NativeRatingDialog({
  member,
  term,
  warning,
  onCoveredChange,
}: {
  member: { id: string; name: string };
  term: number;
  warning: boolean;
  onCoveredChange?: (covered: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [revision, setRevision] = useState(0);
  const label = warning ? "Опомени" : "Додели бодове";
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next && pending) return;
        if (next) onCoveredChange?.(true);
        setOpen(next);
      }}
      onOpenChangeComplete={(next) => {
        if (!next) onCoveredChange?.(false);
      }}
    >
      <DialogTrigger
        render={
          <Button
            variant="outline"
            size="sm"
            data-theme="light"
            aria-disabled={pending || undefined}
          />
        }
      >
        {warning ? <Flag aria-hidden="true" /> : <Vote aria-hidden="true" />}
        <span>{label}</span>
      </DialogTrigger>
      <DialogContent
        data-assembly-rating-dialog=""
        data-theme="light"
        initialFocus="content"
        keepMounted
      >
        {endpoint && siteKey ? (
          <RatingChoices
            key={revision}
            active={open || pending}
            member={member}
            term={term}
            warning={warning}
            endpoint={endpoint}
            siteKey={siteKey}
            credentialStore={voterCredentialStore}
            onRatingMessage={(message) => {
              const visible = message.type !== "assembly-rating-pending";
              setPending(message.type !== "assembly-rating-rejected");
              setOpen(visible);
              onCoveredChange?.(visible);
            }}
            onRecorded={(allowance) => {
              if (allowance.full)
                reportFullWindow(
                  allowance.resetsAt,
                  allowance.siteLimitRevision,
                  allowance.siteLimitWindow,
                );
              setPending(false);
              setOpen(false);
              setRevision((value) => value + 1);
            }}
          />
        ) : (
          <>
            <DialogTitle>Гласање тренутно није доступно.</DialogTitle>
            <DialogDescription>Покушајте поново касније.</DialogDescription>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function NativeCardRatingActions({
  member,
  term,
  onDialogCoveredChange,
}: {
  member: { id: string; name: string };
  term: number;
  onDialogCoveredChange?: (covered: boolean) => void;
}) {
  const open = useVotingOpen();
  useEffect(() => {
    if (open) void prepareVoterIdentity().catch(() => {});
  }, [open]);
  useEffect(() => {
    if (!open) onDialogCoveredChange?.(false);
  }, [open, onDialogCoveredChange]);
  if (!open) return null;
  return (
    <div
      className="assembly-card-actions"
      role="group"
      aria-label="Гласање о раду посланика"
    >
      <NativeRatingDialog
        key={member.id + "vote"}
        member={member}
        term={term}
        warning={false}
        onCoveredChange={onDialogCoveredChange}
      />
      <NativeRatingDialog
        key={member.id + "warning"}
        member={member}
        term={term}
        warning
        onCoveredChange={onDialogCoveredChange}
      />
    </div>
  );
}
