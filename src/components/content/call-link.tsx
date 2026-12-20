import { Phone } from "lucide-react";
import type { ReactNode } from "react";
import { buttonClasses, type ButtonSize, type ButtonVariant } from "@/components/ui/button";
import { site } from "@/config/site";
import type { CtaPosition } from "@/lib/telemetry/tel-click";
import { telHref } from "./contact";

/**
 * Tap-to-call the office, as a button: the one number every call to action on the site dials
 * (the broker's cell shows only beside the firm's own listings, in SecondaryPhones). Never
 * inside another link. `position` says where it is, for the tap counts
 * (src/lib/telemetry/tel-click.ts).
 */
export function CallLink({
  position,
  variant = "primary",
  size = "lg",
  className,
  children = `Call ${site.phone}`,
}: {
  position: CtaPosition;
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <a
      href={telHref(site.phone)}
      data-cta-position={position}
      className={buttonClasses(variant, size, className)}
    >
      <Phone aria-hidden /> {children}
    </a>
  );
}

/** "Call about MLS #10599001", or "Call Adams Realty" for a listing without an MLS number. */
export function listingCallLabel(mlsNumber: string | null | undefined): string {
  const id = mlsNumber?.trim();
  return id ? `Call about MLS #${id}` : `Call ${site.name}`;
}

/**
 * The call bar fixed to the bottom of a page below lg. CSS only: its `contact` marker reserves
 * its height under the footer, keeps toasts above it and hides it while typing, and
 * `data-own-chrome` puts it in the tab bar's place (globals.css, docs/mobile-contracts.md).
 * Opaque, as a blurred fixed bar makes iPhone Safari repaint it on every scrolled frame.
 * A listing has its own, ListingCtaBar.
 */
export function CallBar() {
  return (
    <div
      data-call-bar
      data-bottom-bar="contact"
      data-own-chrome="bottom"
      data-hide-on-keyboard
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-canvas pt-3 pr-safe-4 pb-safe-3 pl-safe-4 lg:hidden print:hidden"
    >
      <CallLink position="sticky_bar" className="h-11 w-full" />
    </div>
  );
}
