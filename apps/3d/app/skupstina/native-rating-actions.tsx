"use client";

import { useEffect, useState } from "react";
import { Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  createDialogController,
  Dialog,
  DialogContent,
  DialogTrigger,
} from "@/components/ui/dialog";
import { RatingChoices } from "../../voting/rating-ballot";
import {
  useVotingWindow,
  reportFullWindow,
} from "@/app/institucije/skupstina/use-voting-hours";
import { assemblyRatingPath } from "../../../../convex/ratingContract";
import { prepareVoterIdentity, voterCredentialStore } from "./voter-identity";

const site = process.env.NEXT_PUBLIC_CONVEX_SITE_URL;
const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
const ratingConfig =
  site && siteKey
    ? { endpoint: new URL(assemblyRatingPath, site), siteKey }
    : null;

function NativeRatingDialog({
  member,
  term,
  warning,
  endpoint,
  siteKey,
  onCoveredChange,
}: {
  member: { id: string; name: string };
  term: number;
  warning: boolean;
  endpoint: URL;
  siteKey: string;
  onCoveredChange?: (covered: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [revision, setRevision] = useState(0);
  const label = warning ? "Опомени" : "Бодуј";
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
            data-release-refresh-blocked={pending || undefined}
          />
        }
      >
        <span>{label}</span>
      </DialogTrigger>
      <DialogContent
        data-assembly-rating-dialog=""
        data-theme="light"
        initialFocus="content"
        keepMounted
      >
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
      </DialogContent>
    </Dialog>
  );
}

export function NativeCardRatingActions({
  member,
  term,
  messageController,
  totalMessages,
  onDialogCoveredChange,
}: {
  member: { id: string; name: string };
  term: number;
  messageController?: ReturnType<typeof createDialogController>;
  totalMessages?: number;
  onDialogCoveredChange?: (covered: boolean) => void;
}) {
  const votingWindow = useVotingWindow();
  const voting = votingWindow?.open ? ratingConfig : null;
  const messageLabel = voting ? "Напиши поруку посланику" : "Порука посланику";
  useEffect(() => {
    if (voting) void prepareVoterIdentity().catch(() => {});
  }, [voting]);
  useEffect(() => {
    if (!voting) onDialogCoveredChange?.(false);
  }, [voting, onDialogCoveredChange]);
  if (!voting && !messageController) return null;
  return (
    <div
      className="assembly-card-actions"
      data-voting-open={voting ? "" : undefined}
      role="group"
      aria-label="Радње за посланика"
    >
      {voting && (
        <NativeRatingDialog
          {...voting}
          key={member.id + "vote"}
          member={member}
          term={term}
          warning={false}
          onCoveredChange={onDialogCoveredChange}
        />
      )}
      {messageController && (
        <DialogTrigger
          key="message"
          controller={messageController}
          aria-label={messageLabel}
          aria-description={
            totalMessages === undefined
              ? undefined
              : `Укупно порука посланику: ${totalMessages}`
          }
          title={messageLabel}
          render={
            <Button
              className="assembly-deputy-message"
              variant="outline"
              size={!voting || totalMessages !== undefined ? "sm" : "icon-sm"}
              data-theme="light"
            />
          }
        >
          <Mail aria-hidden="true" />
          {!voting && (
            <span className="assembly-deputy-message-label">
              {messageLabel}
            </span>
          )}
          {totalMessages !== undefined && (
            <span aria-hidden="true">({totalMessages})</span>
          )}
        </DialogTrigger>
      )}
      {voting && (
        <NativeRatingDialog
          {...voting}
          key={member.id + "warning"}
          member={member}
          term={term}
          warning
          onCoveredChange={onDialogCoveredChange}
        />
      )}
    </div>
  );
}
