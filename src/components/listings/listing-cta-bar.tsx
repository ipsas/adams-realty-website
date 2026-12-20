"use client";

import { useEffect, useState, type MouseEvent, type ReactNode } from "react";
import { CallLink } from "@/components/content/call-link";
import { buttonClasses } from "@/components/ui/button";
import { cn } from "@/lib/cn";

/** Scrolls the contact form into view and puts the cursor in Name. */
function openContactForm(e: MouseEvent) {
  const form = document.getElementById("contact");
  if (!form) return;
  e.preventDefault();
  const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  form.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "start" });
  document.getElementById("c-name")?.focus({ preventScroll: true });
}

/** A link to the listing's contact form (#contact), as a secondary button. */
export function ContactFormLink({ label, className }: { label: ReactNode; className?: string }) {
  return (
    <a
      href="#contact"
      onClick={openContactForm}
      className={buttonClasses("secondary", "md", className)}
    >
      {label}
    </a>
  );
}

/** "Ask about this home" shows as "Ask" below 380px, where the bar needs the room for the price. */
function barLabel(label: string): ReactNode {
  if (!label.startsWith("Ask ")) return label;
  return (
    <span>
      Ask<span className="max-[379.98px]:sr-only">{label.slice(3)}</span>
    </span>
  );
}

/**
 * The listing's call-to-action bar below lg: the price, the contact form (#contact) and, as the
 * primary button, a call to the office. While any part of the form is on screen the bar slides
 * away, so it can't cover the form's own Send button or be mistaken for it. Fixed by CSS, with
 * no scroll listener; its markers reserve its height, like CallBar's. WP5's ListingActionBar
 * replaces it and keeps these rules.
 */
export function ListingCtaBar({ summary, label }: { summary: ReactNode; label: string }) {
  const [formOnScreen, setFormOnScreen] = useState(false);

  useEffect(() => {
    const form = document.getElementById("contact");
    if (!form || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([entry]) => setFormOnScreen(entry.isIntersecting));
    io.observe(form);
    return () => io.disconnect();
  }, []);

  return (
    <div
      data-cta-bar
      data-bottom-bar="contact"
      data-own-chrome="bottom"
      data-state={formOnScreen ? "hidden" : "visible"}
      aria-hidden={formOnScreen || undefined}
      inert={formOnScreen}
      className={cn(
        "fixed inset-x-0 bottom-0 z-40 flex items-center justify-between gap-2 border-t border-line bg-canvas pt-3 pr-safe-4 pb-safe-3 pl-safe-4 transition-transform duration-200 motion-reduce:transition-none lg:hidden print:hidden",
        formOnScreen && "translate-y-full",
      )}
    >
      <div className="min-w-0 [&>p]:truncate">{summary}</div>
      <div className="flex shrink-0 gap-2">
        <ContactFormLink label={barLabel(label)} className="h-11 px-3" />
        <CallLink
          position="sticky_bar"
          size="md"
          className="h-11 px-3.5 max-[379.98px]:[&_svg]:hidden"
        >
          Call
        </CallLink>
      </div>
    </div>
  );
}
