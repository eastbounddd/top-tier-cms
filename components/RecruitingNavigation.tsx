"use client";

import { ChevronDown } from "lucide-react";
import { useId, useRef, useState } from "react";
import { ActiveNavLink } from "@/components/ActiveNavLink";
import { recruitingSections } from "@/lib/articleCategories";
import { SIGNING_TRACKER_PATH } from "@/lib/schoolHub";

export function RecruitingNavigation({ mobile = false, onNavigate }: { mobile?: boolean; onNavigate?: () => void }) {
  const id = useId();
  const toggle = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState<"hover" | "click" | null>(null);
  const close = () => {
    setOpen(null);
    onNavigate?.();
  };

  return <div className="recruiting-nav"
    onPointerEnter={event => {
      if (!mobile && event.pointerType === "mouse") setOpen(current => current ?? "hover");
    }}
    onPointerLeave={event => {
      if (!mobile && event.pointerType === "mouse" && !event.currentTarget.contains(document.activeElement)) setOpen(null);
    }}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(null); }}
    onKeyDown={event => {
      if (event.key === "Escape" && open) {
        event.stopPropagation();
        setOpen(null);
        toggle.current?.focus();
      }
    }}>
    <ActiveNavLink href="/recruiting" label="Recruiting" onClick={close} />
    <button type="button" ref={toggle} className="recruiting-nav-toggle" aria-label="Recruiting sections"
      aria-expanded={Boolean(open)} aria-controls={id} onClick={() => setOpen(current => current === "click" ? null : "click")}>
      <ChevronDown size={14} aria-hidden="true" />
    </button>
    <div id={id} className="recruiting-nav-links" hidden={!open}>
      {Object.values(recruitingSections).map(section => <ActiveNavLink key={section.slug}
        href={section.path} label={section.label} onClick={close} />)}
      <ActiveNavLink href={SIGNING_TRACKER_PATH} label="Signing Tracker" onClick={close} />
    </div>
  </div>;
}
