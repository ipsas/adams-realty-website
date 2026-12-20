import type { Metadata, Viewport } from "next";
import { Fraunces, Inter } from "next/font/google";
import { CopyrightYearProvider } from "@/components/content/copyright-year";
import { MarketTodayProvider } from "@/components/listings/market-today";
import { SavedHomesProvider } from "@/components/listings/saved-homes-provider";
import { SiteChrome } from "@/components/layout/site-chrome";
import { SiteHeader, type HeaderUser } from "@/components/layout/site-header";
import { TabBar } from "@/components/layout/tab-bar";
import { OrganizationJsonLd } from "@/components/seo/json-ld";
import { TelClickTracker } from "@/components/telemetry/tel-click-tracker";
import { InlineScript } from "@/components/theme/inline-script";
import { ThemeSync } from "@/components/theme/theme-sync";
import { PwaRuntime } from "@/components/pwa/pwa-runtime";
import { Toaster } from "@/components/ui/toast";
import { site } from "@/config/site";
import { marketToday } from "@/lib/areas/stats";
import { getSession } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { getSavedListingIds } from "@/lib/listings/queries";
import { OG_BASE } from "@/lib/og";
import { previewPassword } from "@/lib/preview-gate";
import { THEME_COLORS, THEME_SCRIPT } from "@/lib/theme-script";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-fraunces",
  display: "swap",
  axes: ["SOFT", "opsz"],
});

export const metadata: Metadata = {
  metadataBase: new URL(env.NEXT_PUBLIC_SITE_URL),
  title: {
    default: `${site.market.focus.city} Homes, Land & Lake Property | ${site.name}`,
    template: `%s | ${site.name}`,
  },
  description: site.description,
  applicationName: site.name,
  // A page that sets its own openGraph replaces all of this (Next merges segments shallowly);
  // pageOpenGraph(url) repeats it with og:url.
  openGraph: OG_BASE,
  // No images: Next copies openGraph.images, so pages with their own photo keep it here too.
  twitter: { card: "summary_large_image" },
  appleWebApp: { capable: true, title: site.name, statusBarStyle: "default" },
  formatDetection: { telephone: false },
  // Next emits only mobile-web-app-capable for appleWebApp.capable; older iOS wants this one.
  other: { "apple-mobile-web-app-capable": "yes" },
};

export const viewport: Viewport = {
  // Match my device follows the OS; a forced Light or Dark adds meta#theme-color-override
  // first in <head> (THEME_SCRIPT, then applyTheme). No colorScheme meta: CSS sets it.
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: THEME_COLORS.light },
    { media: "(prefers-color-scheme: dark)", color: THEME_COLORS.dark },
  ],
  // Draw under notches/home indicator (content opts in via the --sai-* safe-area utilities)
  // and let Android shrink the layout viewport for the keyboard.
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const session = await getSession();
  const savedIds = session ? await getSavedListingIds(session.user.id) : [];
  const user: HeaderUser = session
    ? {
        id: session.user.id,
        name: session.user.name,
        email: session.user.email,
        image: session.user.image ?? null,
        role: (session.user.role ?? "user") as NonNullable<HeaderUser>["role"],
      }
    : null;
  const gated = previewPassword() !== null;

  return (
    // The head script sets data-theme before first paint; React must keep it.
    <html lang="en" className={`${inter.variable} ${fraunces.variable}`} suppressHydrationWarning>
      <head>
        <InlineScript html={THEME_SCRIPT} />
      </head>
      <body className="flex min-h-dvh flex-col">
        <ThemeSync />
        <a
          href="#main"
          className="sr-only z-[100] rounded-lg bg-ink px-4 py-2 text-on-ink focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
        >
          Skip to content
        </a>
        {/* The MLS copyright year, from the server's clock so hydration agrees at New Year's. */}
        <CopyrightYearProvider year={new Date().getFullYear()}>
          {/* Today's market date, likewise, for the cards' "New" badge. */}
          <MarketTodayProvider today={marketToday()}>
            <SavedHomesProvider initialIds={savedIds} signedIn={!!session}>
              {/* Not on the coming-soon page (/preview), nor while gated on the alert emails' pages
                (src/app/(alerts)). The sample-listings notice rides with the header. */}
              <SiteChrome gated={gated}>
                <SiteHeader user={user} />
              </SiteChrome>
              <div id="main" className="flex flex-1 flex-col">
                {children}
              </div>
              {/* Wherever the header is; visibility is CSS-only (phone:/wide: and chrome markers).
                The firm's one JSON-LD node comes after the page's own. */}
              <SiteChrome gated={gated}>
                <TabBar user={user} />
                <OrganizationJsonLd />
              </SiteChrome>
              <Toaster />
              <PwaRuntime userId={user?.id ?? null} />
              <TelClickTracker />
            </SavedHomesProvider>
          </MarketTodayProvider>
        </CopyrightYearProvider>
      </body>
    </html>
  );
}
