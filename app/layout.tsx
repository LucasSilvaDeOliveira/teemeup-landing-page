import type { Metadata, Viewport } from "next";
import "@fontsource/space-grotesk/700.css";
import "@fontsource/dm-sans/400.css";
import "@fontsource/dm-sans/500.css";
import "@fontsource/dm-sans/600.css";
import "@fontsource/dm-sans/700.css";
import "./globals.css";
import localFont from "next/font/local";
import { BRAND, siteUrl } from "@/lib/config";
import { appStoreId } from "@/lib/app-links";

/*
 * The Latin files of the same fonts through next/font: preloaded in <head> and paired with a fallback adjusted to the
 * same width, so text does not change width when the font arrives (that moved the buttons and crumbs next to the
 * course page's shimmer, CLS > 0). The @fontsource imports above stay for the other character sets (latin-ext etc.).
 */
const bodyFont = localFont({
  src: [
    { path: "../node_modules/@fontsource/dm-sans/files/dm-sans-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "../node_modules/@fontsource/dm-sans/files/dm-sans-latin-500-normal.woff2", weight: "500", style: "normal" },
    { path: "../node_modules/@fontsource/dm-sans/files/dm-sans-latin-600-normal.woff2", weight: "600", style: "normal" },
    { path: "../node_modules/@fontsource/dm-sans/files/dm-sans-latin-700-normal.woff2", weight: "700", style: "normal" },
  ],
  variable: "--font-body",
  display: "swap",
});
const headFont = localFont({
  src: [{ path: "../node_modules/@fontsource/space-grotesk/files/space-grotesk-latin-700-normal.woff2", weight: "700", style: "normal" }],
  variable: "--font-head",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: siteUrl ? new URL(siteUrl) : undefined,
  title: BRAND.name,
  description: BRAND.tagline,
  // Safari on iOS shows its own "Open / Get" app banner at the top; no layout cost. Left out when the App Store URL is unset.
  ...(appStoreId ? { itunes: { appId: appStoreId } } : {}),
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${bodyFont.variable} ${headFont.variable}`}>
      <body>
        {/*
          React may send a large, already finished data block "outlined": the skeleton in place, the content in a hidden
          div that an inline script swaps in at once. Without JavaScript that swap never runs, so show the content
          (at the end of the page) and drop the skeletons instead. The course photo fades in from JavaScript
          (components/FadeImage.tsx), so show it as is.
        */}
        <noscript>
          <style>{`[data-sk]{display:none!important}div[hidden][id^="S:"]{display:block!important}.backdrop img{opacity:1!important}`}</style>
        </noscript>
        {children}
      </body>
    </html>
  );
}
