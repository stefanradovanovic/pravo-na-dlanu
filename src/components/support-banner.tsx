"use client";

import { Heart, Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { DialogTrigger } from "@/components/ui/dialog";
import { SupportDialog } from "./project-support";

const appeal =
  "Како бисмо омогућили чешће и обимније гласање поводом разних тема, морамо да покријемо трошкове сервера.";
const invitation = "Хајде да заједно омогућимо гласање свима.";

export function SupportBanner() {
  const [paused, setPaused] = useState(false);
  const banner = useRef<HTMLDivElement>(null);

  // Anchor links and sticky reader controls need the full height, including
  // wrapped text in reduced-motion mode. The chamber has its own header.
  useEffect(() => {
    const masthead = banner.current?.closest<HTMLElement>(".site-masthead");
    if (!masthead) return;
    const root = document.documentElement;
    const measure = () =>
      root.style.setProperty("--header-height", masthead.offsetHeight + "px");
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(masthead);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--header-height");
    };
  }, []);

  return (
    <div
      ref={banner}
      className="support-banner"
      data-nosnippet=""
      data-paused={paused || undefined}
    >
      <SupportDialog>
        <DialogTrigger
          className="support-window"
          aria-label={"Отвори податке за уплату. " + appeal + " " + invitation}
        >
          <span className="support-still" aria-hidden="true">
            <Heart size={15} className="support-heart" fill="currentColor" />{" "}
            {appeal}{" "}
            <Heart size={15} className="support-heart" fill="currentColor" />{" "}
            {invitation}
          </span>
          <span className="support-track" aria-hidden="true">
            {[0, 1].map((copy) => (
              <span className="support-repeat" key={copy}>
                {[
                  appeal,
                  invitation,
                  appeal,
                  invitation,
                  appeal,
                  invitation,
                ].map((text, index) => (
                  <span key={index}>
                    <Heart
                      size={15}
                      className="support-heart"
                      fill="currentColor"
                    />
                    <span className="support-message">{text}</span>
                  </span>
                ))}
              </span>
            ))}
          </span>
        </DialogTrigger>
      </SupportDialog>
      <Button
        variant="ghost"
        size="icon-xs"
        className="support-pause"
        aria-label={
          paused ? "Покрени померање поруке" : "Заустави померање поруке"
        }
        onClick={() => setPaused(!paused)}
      >
        {paused ? <Play /> : <Pause />}
      </Button>
    </div>
  );
}
