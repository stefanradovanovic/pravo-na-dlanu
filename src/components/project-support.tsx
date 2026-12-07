"use client";

import { Copy, ExternalLink, Heart } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

// Keep the bank details exactly as encoded in the supplied NBS IPS QR.
const account = "325-9300500450821-40";
const label = "Подржи пројекат";

export function ProjectSupport({ labeled = false }: { labeled?: boolean }) {
  return (
    <SupportDialog>
      <DialogTrigger
        render={
          labeled ? (
            <Button size="sm" />
          ) : (
            <Button variant="ghost" size="icon-sm" />
          )
        }
        data-support-trigger=""
        aria-label={labeled ? "Донирај" : label}
        title={labeled ? undefined : label}
      >
        <Heart
          className="support-heart"
          fill="currentColor"
          aria-hidden="true"
        />
        {labeled && <span>Донирај</span>}
      </DialogTrigger>
    </SupportDialog>
  );
}

export function SupportDialog({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState("");

  async function copyAccount() {
    try {
      await navigator.clipboard.writeText(account.replaceAll("-", ""));
      setMessage("Број рачуна је копиран.");
    } catch {
      setMessage("Означи број рачуна изнад и копирај га ручно.");
    }
  }

  return (
    <Dialog onOpenChange={() => setMessage("")}>
      {children}
      <DialogContent initialFocus="content" className="max-sm:px-5!">
        <DialogHeader className="items-center text-center pr-0!">
          <Heart className="text-brand" aria-hidden="true" />
          <DialogTitle className="text-balance">
            Подржи Право на длану
          </DialogTitle>
          <DialogDescription className="text-pretty">
            Твоја уплата покрива трошкове сервера и помаже да сајт остане
            бесплатан за све.
          </DialogDescription>
        </DialogHeader>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-border pb-4">
          <p className="text-sm font-semibold">Подршка из иностранства</p>
          <Button
            render={
              <a
                href="https://paypal.me/klarapelhe"
                target="_blank"
                rel="noopener noreferrer"
              />
            }
          >
            Отвори PayPal
            <span className="sr-only"> у новој картици</span>
            <ExternalLink aria-hidden="true" />
          </Button>
        </div>
        <figure className="grid justify-items-center gap-3">
          {/* Hide only the uneven outer lines of the supplied screenshot. */}
          <div className="relative w-52 max-w-full overflow-hidden rounded-lg after:absolute after:inset-0 after:rounded-lg after:border-2 after:border-foreground">
            {/* The standalone law reader also renders this original, unprocessed QR. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              className="block h-auto w-full scale-[1.04]"
              src="/project-support.png"
              alt="НБС ИПС код за уплату на рачун наведен испод"
              width={312}
              height={316}
            />
          </div>
          <figcaption className="text-center text-sm text-balance">
            У апликацији банке изабери „IPS скенирај“ и унеси износ по жељи у
            динарима.
          </figcaption>
        </figure>
        <section
          aria-label="Ручна уплата"
          className="mt-5 grid gap-3 border-t border-border pt-4"
        >
          <h3 className="font-semibold">Ручна уплата</h3>
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted px-3 py-2">
            <div className="text-left">
              <p className="text-sm text-muted-foreground">Број рачуна</p>
              <p className="select-all text-sm font-semibold tabular-nums">
                {account}
              </p>
            </div>
            <Button
              size="icon-sm"
              aria-label="Копирај број рачуна"
              title="Копирај број рачуна"
              onClick={copyAccount}
            >
              <Copy aria-hidden="true" />
            </Button>
          </div>
          <p role="status" className="text-sm empty:sr-only">
            {message}
          </p>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 text-sm [&>dt]:text-left [&>dt]:text-muted-foreground [&>dd]:text-right">
            <dt>Прималац</dt>
            <dd>Klara Pelhe</dd>
            <dt>Сврха уплате</dt>
            <dd>Podrška projektu</dd>
            <dt>Шифра плаћања</dt>
            <dd>289</dd>
          </dl>
        </section>
      </DialogContent>
    </Dialog>
  );
}
