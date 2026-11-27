/** Public origin, e.g. "https://teemeup.ai". Empty until the domain is decided. Never guess a domain. */
const raw = (process.env.NEXT_PUBLIC_SITE_URL ?? "").trim().replace(/\/+$/, "");
export const siteUrl: string | null = raw || null;

/**
 * Indexing is only allowed once the public origin is set, and can be switched off with NEXT_PUBLIC_NOINDEX=1
 * (staging, previews). While off, every response carries `X-Robots-Tag: noindex` and pages render `noindex`.
 */
export const indexingAllowed: boolean = siteUrl !== null && process.env.NEXT_PUBLIC_NOINDEX !== "1";

/**
 * Brand-level links. chatBaseUrl is the v3 customer web app (Bob), from NEXT_PUBLIC_WEB_APP_URL (public, inlined at
 * build time); a course's `bob.web_url` from the Site API wins over it. The fallback is the live web app.
 * Store links (and the App Store id for the Safari app banner) come from env, via lib/app-links.ts only.
 */
export const APP = {
  chatBaseUrl: /^https?:\/\/\S+$/i.test((process.env.NEXT_PUBLIC_WEB_APP_URL ?? "").trim())
    ? (process.env.NEXT_PUBLIC_WEB_APP_URL as string).trim().replace(/\/+$/, "")
    : "https://web.teemeup.ai",
} as const;

/** A hub (list page) is indexable only with at least this many published courses. Our own rule; tune after the pilot. */
export const HUB_MIN_COURSES = 3;

export const showGate = process.env.NEXT_PUBLIC_SHOW_GATE === "1";

export const BRAND = { name: "Teemeup", purple: "#4817CE", tagline: "Book your next round with Bob, the AI that finds your tee time." } as const;

export function coursePath(c: { country: string; region: string; slug: string }) {
  return `/courses/${c.country}/${c.region}/${c.slug}`;
}

/** Absolute URL, or null while the site URL is not configured. */
export function absoluteUrl(path: string): string | null {
  return siteUrl ? `${siteUrl}${path}` : null;
}
