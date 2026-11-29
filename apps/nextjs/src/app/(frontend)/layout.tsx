import type { Metadata, Viewport } from "next";

import { cn } from "@acme/ui";
import { themeDetectorScript, ThemeProvider } from "@acme/ui/theme";
import { Toaster } from "@acme/ui/toast";

import { Providers } from "~/app/providers";
import { AuthUrlMessage } from "~/components/auth/auth-url-message";
import { ThemeStyle } from "~/components/theme-style";
import { getBranding } from "~/lib/payload";

import "~/lib/mod/host-services";

import { getSiteUrl } from "~/lib/site-url";
// The curated font set (shared with the Payload admin). Its variables go on
// <html> so the :root `--font-sans` override resolves them.
import { fontVariables } from "~/lib/theme/fonts";

import "~/app/styles.css";

const description =
  "Dream Starter Kit: a free, open-source starter for your website and iPhone and Android apps, on one Supabase backend.";

const siteUrl = getSiteUrl();

/**
 * Metadata is branding-aware: the app name + favicon come from the
 * `theme-settings` CMS global (with the kit's defaults as fallback), so a cloner
 * rebrands the title/icon from `/admin/theme` without touching code.
 */
export async function generateMetadata(): Promise<Metadata> {
  const { appName, appIconUrl } = await getBranding();
  // Static favicon set (RealFaviconGenerator output, in /public) used by default.
  // When a CMS branding `appIcon` is uploaded it overrides the head <link> icons,
  // so a cloner can rebrand from /admin/theme without touching code — the static
  // PNGs/manifest stay as the baseline (Android PWA, legacy shortcut).
  const icons: Metadata["icons"] = appIconUrl
    ? { icon: appIconUrl, apple: appIconUrl }
    : {
        icon: [
          { url: "/favicon.ico", sizes: "any" },
          { url: "/favicon.svg", type: "image/svg+xml" },
          { url: "/favicon-96x96.png", type: "image/png", sizes: "96x96" },
        ],
        shortcut: "/favicon.ico",
        apple: { url: "/apple-touch-icon.png", sizes: "180x180" },
      };
  return {
    metadataBase: new URL(siteUrl),
    title: { default: appName, template: `%s · ${appName}` },
    applicationName: appName,
    description,
    keywords: [
      "Next.js",
      "Expo",
      "React Native",
      "Supabase",
      "Turborepo",
      "starter kit",
      "Stripe",
      "Vercel AI",
      "Row-Level Security",
    ],
    authors: [{ name: "VPV Group, LLC" }],
    icons,
    manifest: "/site.webmanifest",
    openGraph: {
      type: "website",
      locale: "en_US",
      title: appName,
      description,
      url: siteUrl,
      siteName: appName,
    },
    twitter: { card: "summary_large_image", title: appName, description },
    robots: { index: true, follow: true },
  };
}

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#FFFFFF" },
    { media: "(prefers-color-scheme: dark)", color: "#090C14" },
  ],
};

export default function RootLayout(props: { children: React.ReactNode }) {
  return (
    <html lang="en" className={fontVariables} suppressHydrationWarning>
      <head>
        <ThemeStyle />
      </head>
      <body
        className={cn(
          "bg-background text-foreground min-h-screen font-sans antialiased",
        )}
      >
        {/* No-flash theme detector: sets the light/dark/auto class on <html>
            before first paint. It is the first thing in <body>, not in <head>:
            an inline script after the stylesheets makes the HTML parser wait
            for the CSS, and Next starts hydrating as soon as its async chunks
            load — so a head script let hydration begin before <body> was
            parsed ("Hydration failed … <meta charset>" on /sign-in). Here the
            parser can stop only after <body> exists, and the script still runs
            before any content paints. Not next/script `beforeInteractive`: in
            the App Router it re-inserts the script into <head> and has the same
            race. */}
        <script
          id="theme-detector"
          dangerouslySetInnerHTML={{ __html: themeDetectorScript }}
        />
        <ThemeProvider>
          <Providers>{props.children}</Providers>
          <Toaster />
          <AuthUrlMessage />
        </ThemeProvider>
      </body>
    </html>
  );
}
