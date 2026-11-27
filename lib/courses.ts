import "server-only";
import { cache } from "react";
import { APP } from "./config";
import { storeLinks } from "./app-links";
import type { CourseData, TeeTimeDay, TeeTimeSlot } from "./course-data";
import { addDays, todayAt } from "./day-view";
import { cottonwood, fixtureDay, highlandCreek, theDivide, tradition, waterford } from "./fixtures";
import { fixtureSiteApi } from "./fixture-site-api";

/**
 * DATA LAYER. The only place that knows where course data comes from.
 *
 * - SITE_API_URL empty      -> the curated example fixtures (lib/fixtures.ts). What `next build` uses by default.
 * - SITE_API_URL=fixtures   -> the Site API code path (mapping included) fed by lib/fixture-site-api.ts, which has the
 *                              same wire shape as chat-v3. Use it to test the mapping without the network.
 * - SITE_API_URL=<url>      -> chat-v3's read-only Site API, called from the server only, with SITE_API_KEY in the
 *                              `x-site-key` header (SITE_API_KEY_HEADER overrides the name). Course data is cached
 *                              5 min per fetch; any call whose tee times are shown is no-store (see siteFetch).
 *
 * SITE_API_URL includes the path prefix (e.g. http://192.168.0.42:8004/site/v1), so a prefix change is an env change.
 *
 * Contract for callers: return null for an unknown course or day; throw for transient failures (the page then shows
 * the block's error boundary; for course data the fetch cache keeps the last good answer, tee times are never kept).
 *
 * chat-v3 does NOT send: designer, photos[], policies{}, updated_at, description_source (nor par, year opened,
 * amenities, FAQ, cart flag). They map to null / empty, so the page hides those parts. Of the policies, only
 * booking_window_days and max_players exist (top-level fields); they are mapped. Consequence: the publication gate
 * (lib/course-data.ts) reports "description has no recorded source" for every live course, so live pages are noindex.
 * theme is sent but not used yet (no single brand colour). photo_url is the hero and card image.
 */

/**
 * Fetch-cache lifetime of course data (the list, and a course looked up only for its id). The pages render per
 * request; this cache is what limits chat-v3 to one call per path per 5 minutes. A stale answer is served at once and
 * refreshed in the background; only 200 answers are kept.
 */
const REVALIDATE_SECONDS = 300;
/**
 * Tee times are never cached on the landing side (work #25): every call whose answer is shown as tee times (the course
 * page and its Markdown twin, the date picker, the tee sheet refresh) uses `cache: "no-store"`, so each view asks the
 * Site API. How fresh chat-v3's own answer is (its warm cache, up to ~4 min) is chat-v3's side.
 */
const NO_STORE = "no-store" as const;
type Freshness = number | typeof NO_STORE;
/**
 * How long one Site API call may take. Kept at 15 s / 8 s after chat-v3's timings (work #8, 2026-11-26): the list
 * (days=3) takes ~11.3 s when its warm cache is cold (process just started) and ~7 ms warm (refreshed every 240 s);
 * by-slug / by-id answer in milliseconds warm. A list limit under ~12 s would make every cold call fail, so 15 s
 * leaves a margin; 8 s for one course covers a cold single-course CourseRev lookup. Pages never wait on these: the
 * shell streams at once and only the data blocks show a shimmer until the call answers or times out.
 */
const LIST_TIMEOUT_MS = 15000;
const TIMEOUT_MS = 8000;
/**
 * ISR lifetime of a cached route (llms.txt, sitemap) whose render used a fallback (timeout, network error, list 404 or
 * an empty list). Without this, an empty list would be cached for the full 300 s; with it the route is regenerated
 * after 30 s. The course pages render per request and the fetch cache never keeps a failed call, so there the next
 * visit simply tries again.
 */
const FALLBACK_REVALIDATE_SECONDS = 30;
/** Days of tee times rendered in the server HTML (list and detail calls ask for this many). */
const SSR_DAYS = 3;
/** chat-v3 accepts days=0..7: the most days ahead (today included) the Site API can answer. */
export const API_MAX_DAYS = 7;
/** Booking window when a course has no policy for it and the data is not from the API. */
const DEFAULT_WINDOW_DAYS = 14;

const FIXTURES: CourseData[] = [highlandCreek, tradition, theDivide, waterford, cottonwood];

const apiBase = (process.env.SITE_API_URL ?? "").trim().replace(/\/+$/, "");
const apiKey = (process.env.SITE_API_KEY ?? "").trim();
const apiKeyHeader = (process.env.SITE_API_KEY_HEADER ?? "").trim() || "x-site-key";
const useApi = apiBase !== "";
const useWireFixtures = apiBase === "fixtures";

// ---------- Site API wire shapes (chat-v3 app/site/models.py, confirmed in room messages #390, #416, #418) ----------

export type SiteSlot = {
  /** "HH:MM", zero-padded 24h, local clock at the course. */
  time: string;
  /** Dollars for one player, 2 decimals; null when no price is published. Not cents. */
  price: number | null;
  currency: string;
  price_display: string;
  /** Open spots, 1-4. */
  spots: number;
  holes: number;
};
/**
 * One calendar day at the course. `days=N` gives N consecutive days starting at the course's local today; on today,
 * slots already past are removed. status: "ready" (slots), "empty" (none open), "unavailable" (lookup failed).
 */
export type SiteTeeDay = {
  date: string;
  /** ISO-8601 UTC, when CourseRev was queried. Present on every status. */
  as_of: string;
  status: "ready" | "empty" | "unavailable";
  message?: string;
  currency?: string;
  slots: SiteSlot[];
};
export type SiteNearby = { id: string; slug: string; country: string; region: string; name: string; city: string; distance_km: number | null };

/** One course: an item of GET /courses, or the body of GET /courses/{id} and GET /courses/by-slug/... */
export type SiteCourse = {
  /** chat-v3 course id (uuid), used for the detail route. */
  id: string;
  slug: string;
  /** ISO 3166-1 alpha-2, lower case. */
  country: string;
  /** State code, lower case. */
  region: string;
  city: string;
  name: string;
  /** Always an object; each part "" when unknown. `full` is the one-line address. */
  address: { street: string; postal_code: string; full: string };
  /** E.164 or null. */
  phone: string | null;
  website: string | null;
  /** null when missing or 0,0. */
  geo: { lat: number; lng: number } | null;
  /** IANA zone, or null. */
  time_zone: string | null;
  holes: number | null;
  description: string | null;
  photo_url?: string | null;
  logo_url: string | null;
  theme?: Record<string, string | null> | null;
  app_link?: string | null;
  /** Contract v3 draft: base URL of the v3 customer web app for this course's Ask Bob links. Optional. */
  bob?: { web_url?: string | null } | null;
  booking?: { provider: string; courserev_id: string; api_version: string };
  booking_window_days?: number | null;
  max_players?: number | null;
  has_tee_times?: boolean;
  /** The first `days` calendar days, course-local today first. */
  tee_days: SiteTeeDay[];
  /** Nearby courses, nearest first. */
  nearby: SiteNearby[];
  /** Not sent on single-course bodies today; the list carries it at the top. */
  generated_at?: string;
};

/** GET /courses?days=0..7&has_tee_times=bool */
export type SiteCourseList = { generated_at: string; days: number; total: number; courses: SiteCourse[] };

class SiteApiError extends Error {}

type SiteFetchOptions = {
  timeoutMs?: number;
  /**
   * "null" (default): a timeout or network error logs one warning and returns null, so pages fall back (empty list,
   * or 404 for one course) instead of crashing. "throw": the caller wants an error state (the date picker).
   */
  onUnreachable?: "null" | "throw";
  /**
   * "null" (default): 404 means "unknown course", returns null quietly. "fallback": for a route that always exists
   * (the list), a 404 means a wrong SITE_API_URL or a tunnel whose endpoint is offline (ngrok then answers with an
   * HTML 404), so it is treated like a timeout: one warning, null, short ISR.
   */
  notFound?: "null" | "fallback";
  /** Called when the call fell back to null (timeout / network error, or a 404 with notFound "fallback"). */
  onFallback?: () => void;
};

/** Why a call never got an HTTP answer, in a few words. Never includes the URL host or the key. */
function unreachableReason(err: unknown): string | null {
  const name = err instanceof Error ? err.name : "";
  if (name === "TimeoutError") return "timed out";
  if (name === "AbortError") return "aborted";
  // undici reports DNS, refused, reset and TLS failures as TypeError("fetch failed") with the code on `cause`.
  if (err instanceof TypeError) {
    const code = (err.cause as { code?: unknown } | undefined)?.code;
    return `network error${typeof code === "string" ? ` (${code})` : ""}`;
  }
  return null;
}

/**
 * Test aid, only with SITE_API_URL=fixtures: SITE_API_FIXTURE_DELAY_MS delays every call and
 * SITE_API_FIXTURE_LIST_DELAY_MS the list call (GET /courses), to see the shimmer skeletons. A delay at or above the
 * call's timeout behaves like a real timeout (same log line, same fallback).
 */
function fixtureDelayMs(path: string): number {
  const list = path.split("?")[0] === "/courses";
  const raw = (list ? process.env.SITE_API_FIXTURE_LIST_DELAY_MS : undefined) ?? process.env.SITE_API_FIXTURE_DELAY_MS ?? "";
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

async function fixtureFetch(path: string, timeoutMs: number): Promise<unknown> {
  const delay = fixtureDelayMs(path);
  if (delay > 0) {
    await new Promise((r) => setTimeout(r, Math.min(delay, timeoutMs)));
    if (delay >= timeoutMs) throw Object.assign(new Error("fixture delay reached the timeout"), { name: "TimeoutError" });
    console.info(`[courses] ${path} fixtures in ${delay}ms`);
  }
  return fixtureSiteApi(path);
}

/**
 * Called when a page falls back. Lowers the ISR lifetime of the page being rendered to FALLBACK_REVALIDATE_SECONDS:
 * Next sets a page's revalidate to the lowest `next.revalidate` of the fetches made while rendering it. A data: URL
 * needs no network. Outside a page render (route handlers, generateStaticParams) it changes nothing.
 */
async function shortenIsr(): Promise<void> {
  try {
    await fetch("data:text/plain,site-api-fallback", { next: { revalidate: FALLBACK_REVALIDATE_SECONDS } });
  } catch {
    // Not worth failing the page for.
  }
}

async function siteFetch<T>(path: string, freshness: Freshness, opts: SiteFetchOptions = {}): Promise<T | null> {
  const timeoutMs = opts.timeoutMs ?? TIMEOUT_MS;
  try {
    if (useWireFixtures) {
      const body = (await fixtureFetch(path, timeoutMs)) as T | null;
      if (freshness === NO_STORE) console.info(`[courses] ${path} fixtures no-store`);
      return body;
    }
    const started = Date.now();
    // In dev, skip the data cache so each page load actually reaches the Site API. Production keeps the fetch cache
    // for course data (5 min, stale served while refreshing); tee times are always no-store.
    const noStore = freshness === NO_STORE || process.env.NODE_ENV === "development";
    const res = await fetch(`${apiBase}${path}`, {
      headers: { [apiKeyHeader]: apiKey, accept: "application/json" },
      ...(noStore ? { cache: NO_STORE } : { next: { revalidate: freshness as number } }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const cache = res.headers.get("x-nextjs-cache");
    // Host and key stay out of the log. This is the only place an upstream call shows up;
    // the dev server otherwise prints only the page request (GET /courses 200).
    console.info(`[courses] ${path} ${res.status} in ${Date.now() - started}ms${noStore ? " no-store" : cache ? ` cache ${cache}` : ""}`);
    if (res.status === 404) {
      if (opts.notFound === "fallback") {
        console.warn(`[courses] Site API ${path} answered 404; using fallback, retried on a later request`);
        opts.onFallback?.();
        await shortenIsr();
      }
      return null;
    }
    // Never echo the key or the response body: it may hold internals.
    if (!res.ok) throw new SiteApiError(`Site API ${path.split("?")[0]} answered ${res.status}`);
    // Inside the try: the timeout also covers reading the body.
    return (await res.json()) as T;
  } catch (err) {
    // HTTP errors (401, 5xx) and bad JSON are not "unreachable": they still throw, so a wrong key stays loud.
    const reason = unreachableReason(err);
    if (reason === null) throw err;
    // Path only (no host, no key), so the log is safe to share.
    const msg = `Site API ${path} ${reason === "timed out" ? `timed out after ${timeoutMs} ms` : reason}`;
    if (opts.onUnreachable === "throw") throw new SiteApiError(msg);
    console.warn(`[courses] ${msg}; using fallback, retried on a later request`);
    opts.onFallback?.();
    await shortenIsr();
    return null;
  }
}

const seg = encodeURIComponent;

/**
 * Zone used when chat-v3 sends time_zone null. Every listed course today is in the US; Eastern is the most common.
 * Only affects which date counts as "today" for such a course (chat-v3 uses its own fallback for the tee days).
 */
const FALLBACK_TIME_ZONE = "America/New_York";

/** "HH:MM" (what chat-v3 sends); also tolerates "7:05" or an ISO timestamp. null if there is no time in it. */
function hhmm(t: string): string | null {
  const m = /T?(\d{1,2}):(\d{2})/.exec(t ?? "");
  return m ? `${m[1].padStart(2, "0")}:${m[2]}` : null;
}

function toSlot(s: SiteSlot): TeeTimeSlot | null {
  const time = hhmm(s.time);
  if (!time) return null;
  // The page shows USD only; another currency reads "Price on request" instead of a wrong "$".
  const usd = !s.currency || s.currency.toUpperCase() === "USD";
  const priceUsd = usd && typeof s.price === "number" && Number.isFinite(s.price) ? s.price : null;
  return { time, priceUsd, spots: s.spots ?? 0, holes: s.holes === 9 ? 9 : 18, cart: null };
}

/** "ready" and "empty" days become a TeeTimeDay ("empty" = no slots). "unavailable" (lookup failed) gives null. */
function toDay(d: SiteTeeDay, asOf: string): TeeTimeDay | null {
  if (d.status === "unavailable") return null;
  return { date: d.date, asOf: d.as_of || asOf, slots: (d.slots ?? []).map(toSlot).filter((x): x is TeeTimeSlot => x !== null) };
}

function toAddress(a: SiteCourse["address"]): CourseData["facts"]["address"] {
  return { street: a?.street ?? "", postalCode: a?.postal_code ?? "" };
}

/** chat-v3 sends one photo_url and no width or height. These course images are 1000×900. */
const PHOTO_WIDTH = 1000;
const PHOTO_HEIGHT = 900;

function toPhotos(s: SiteCourse): CourseData["facts"]["photos"] {
  const url = s.photo_url?.trim();
  if (!url) return [];
  return [{ url, alt: s.name, width: PHOTO_WIDTH, height: PHOTO_HEIGHT }];
}

function toPolicies(s: SiteCourse): CourseData["ops"]["policies"] {
  const p: CourseData["ops"]["policies"] = {};
  if (s.booking_window_days) p.bookingWindowDays = s.booking_window_days;
  if (s.max_players) p.maxPlayers = s.max_players;
  return p;
}

/** Map the API record to the page contract. Fields chat-v3 does not send stay null / empty, so the page hides them. */
function toCourseData(s: SiteCourse, generatedAt: string): CourseData {
  const api = { source: "chat-v3 Site API", retrievedOn: generatedAt.slice(0, 10) };
  return {
    facts: {
      slug: s.slug,
      name: s.name,
      country: s.country.toLowerCase(),
      region: s.region.toLowerCase(),
      city: s.city ?? "",
      address: toAddress(s.address),
      phone: s.phone ?? null,
      website: s.website ?? null,
      geo: s.geo ?? null,
      timeZone: s.time_zone || FALLBACK_TIME_ZONE,
      holes: s.holes ?? 18,
      par: null, // not sent
      designer: null, // not sent: "Architect" row hidden
      yearOpened: null, // not sent
      description: s.description ?? null,
      amenities: [], // not sent: "What is on site" hidden
      photos: toPhotos(s),
      logoUrl: s.logo_url ?? null,
      themeColor: null, // theme{} has no single brand colour: Teemeup purple
    },
    ops: {
      // Unavailable days are left out; the page shows only days with open slots anyway.
      teeTimes: (s.tee_days ?? []).map((d) => toDay(d, generatedAt)).filter((d): d is TeeTimeDay => d !== null),
      // Only booking window and max players are sent; cancellation, dress code, carts, walking stay hidden.
      policies: toPolicies(s),
      faq: [], // not sent
    },
    teemeup: {
      appStoreUrl: storeLinks.appStoreUrl,
      playStoreUrl: storeLinks.playStoreUrl,
      chatBaseUrl: s.bob?.web_url?.trim() || APP.chatBaseUrl,
      courseId: s.id ? String(s.id) : undefined,
      // chat-v3 ids of nearby courses; getNearby resolves them against the course list.
      nearby: (s.nearby ?? []).map((n) => String(n.id)),
    },
    // No description provenance: chat-v3 does not send description_source.
    provenance: { name: api, address: api, geo: api, teeTimes: api },
  };
}

/** chat-v3 id of each course, kept out of CourseData so the page contract stays source-neutral. */
const apiIds = new WeakMap<CourseData, string>();

function adopt(s: SiteCourse, generatedAt: string): CourseData {
  const c = toCourseData(s, generatedAt);
  apiIds.set(c, String(s.id));
  return c;
}

/**
 * The list call and whether it worked. `unavailable`: the Site API answered non-2xx, timed out, could not be reached,
 * or sent a body that is not JSON. `error` is set when the call threw (non-2xx, bad JSON); fetchAll rethrows it so
 * listCourses' callers behave as before. One call per request (React cache).
 */
type ListOutcome = { courses: CourseData[]; unavailable: boolean; error?: unknown };

const fetchList = cache(async (): Promise<ListOutcome> => {
  let fellBack = false;
  try {
    const body = await siteFetch<SiteCourseList>(`/courses?days=${SSR_DAYS}`, REVALIDATE_SECONDS, {
      timeoutMs: LIST_TIMEOUT_MS,
      notFound: "fallback",
      onFallback: () => {
        fellBack = true;
      },
    });
    const courses = body?.courses ?? [];
    // Never keep an empty list (fallback or not) as the page for the full 5 minutes: the next request after 30 s retries.
    if (courses.length === 0) await shortenIsr();
    const at = body?.generated_at ?? new Date().toISOString();
    return { courses: courses.map((s) => adopt(s, at)), unavailable: fellBack || body === null };
  } catch (error) {
    // SiteApiError messages hold the path and status only. Other errors (e.g. a JSON parse error) can quote the
    // response body, so only their name is logged.
    const what = error instanceof SiteApiError ? error.message : `Site API /courses sent an unreadable answer (${error instanceof Error ? error.name : "error"})`;
    console.warn(`[courses] ${what}; course list shown as unavailable, retried on a later request`);
    await shortenIsr();
    return { courses: [], unavailable: true, error };
  }
});

const fetchAll = cache(async (): Promise<CourseData[]> => {
  const { courses, error } = await fetchList();
  if (error !== undefined) throw error;
  return courses;
});

/** The same course without tee times (the API was unreachable): the page then shows no tee sheet, only "ask Bob". */
function withoutTeeTimes(c: CourseData): CourseData {
  const copy: CourseData = { ...c, ops: { ...c.ops, teeTimes: [] } };
  const id = apiIds.get(c);
  if (id !== undefined) apiIds.set(copy, id);
  return copy;
}

/**
 * One course by its page address. Uses the by-slug route; on 404 (route not live yet, or course unknown) it looks
 * the course up in the cached `/courses` list. TODO: drop the fallback once chat-v3's by-slug route answers.
 * `live`: the caller shows the tee times, so the call is no-store (one Site API call per view). Otherwise the
 * caller only needs course data (e.g. the id for the date picker) and the 5-minute cache applies.
 * React's cache() makes it one call per request however many parts of the page ask (metadata, body, crumb).
 */
const fetchOne = cache(async (country: string, region: string, slug: string, live: boolean): Promise<CourseData | null> => {
  const s = await siteFetch<SiteCourse>(`/courses/by-slug/${seg(country)}/${seg(region)}/${seg(slug)}?days=${SSR_DAYS}`, live ? NO_STORE : REVALIDATE_SECONDS);
  if (s) return adopt(s, s.generated_at ?? new Date().toISOString());
  const all = await fetchAll();
  const hit = all.find((c) => c.facts.country === country && c.facts.region === region && c.facts.slug === slug) ?? null;
  // A not-found course page may just mean the Site API was down: keep that 404 for 30 s, not 5 minutes.
  if (!hit) {
    await shortenIsr();
    return null;
  }
  if (!live) return hit;
  // The cached list's tee times are up to 5 minutes old: never show them. Ask for this course's days live instead,
  // and if that fails too, show the course without a tee sheet (the page keeps its "ask Bob" links).
  const id = apiIds.get(hit);
  const one = id === undefined ? null : await siteFetch<SiteCourse>(`/courses/${seg(id)}?days=${SSR_DAYS}`, NO_STORE).catch(() => null);
  return one ? adopt(one, one.generated_at ?? new Date().toISOString()) : withoutTeeTimes(hit);
});

// ---------- Public functions used by the pages, hubs, sitemap, llms.txt and /api/tee-times ----------

/**
 * One course for a page that shows its tee times (course page, Markdown twin). Always a fresh Site API call
 * (no-store); its tee times are as fresh as chat-v3's answer.
 */
export async function getCourse(country: string, region: string, slug: string): Promise<CourseData | null> {
  if (!useApi) return FIXTURES.find((c) => c.facts.country === country && c.facts.region === region && c.facts.slug === slug) ?? null;
  return fetchOne(country, region, slug, true);
}

/**
 * One course when only its course data is used, never its tee times (the /api/tee-times route needs the id and the
 * booking window). Kept in the 5-minute fetch cache.
 */
export async function getCourseInfo(country: string, region: string, slug: string): Promise<CourseData | null> {
  if (!useApi) return getCourse(country, region, slug);
  return fetchOne(country, region, slug, false);
}

export async function listCourses(): Promise<CourseData[]> {
  if (!useApi) return FIXTURES;
  return fetchAll();
}

/**
 * false when the Site API list call failed this request (non-2xx, timeout, network error, unreadable body), so a page
 * can show "unavailable" instead of an empty list or a crash. Always true with the fixtures (SITE_API_URL empty).
 * Shares the one list call with listCourses().
 */
export async function courseListAvailable(): Promise<boolean> {
  if (!useApi) return true;
  return !(await fetchList()).unavailable;
}

/** Resolve `teemeup.nearby` (slugs in the fixtures, chat-v3 ids with the API) to courses, in order. Unknown ones are skipped. */
export async function getNearby(c: CourseData): Promise<CourseData[]> {
  const all = await listCourses();
  if (useApi) return c.teemeup.nearby.map((id) => all.find((x) => apiIds.get(x) === id)).filter((x): x is CourseData => Boolean(x));
  const sameCountry = (x: CourseData) => x.facts.country === c.facts.country;
  return c.teemeup.nearby
    .map((slug) => all.find((x) => x.facts.slug === slug && sameCountry(x)) ?? all.find((x) => x.facts.slug === slug))
    .filter((x): x is CourseData => Boolean(x));
}

/** Days the date picker offers, today included. With the API it is capped at what chat-v3 can answer. */
export function teeTimeWindowDays(c: CourseData): number {
  const policy = c.ops.policies.bookingWindowDays;
  return useApi ? Math.min(policy ?? API_MAX_DAYS, API_MAX_DAYS) : (policy ?? DEFAULT_WINDOW_DAYS);
}

/**
 * Tee times of one course on one day (local date at the course), for the date picker.
 * Read from GET /courses/{id}?days=N, where N reaches the asked date. A day with an empty `slots` list when nothing
 * is bookable, null when the day is outside what the API can answer or the course is unknown. Throws when chat-v3
 * says the day is "unavailable" (CourseRev lookup failed) or the Site API cannot be reached (timeout, network error),
 * so the picker shows its error state, not "no tee times".
 */
export async function getTeeTimes(c: CourseData, date: string): Promise<TeeTimeDay | null> {
  if (!useApi) return fixtureDay(c.facts.slug, date);
  const today = todayAt(c.facts.timeZone);
  let n = 0;
  while (n < API_MAX_DAYS && addDays(today, n) !== date) n++;
  if (n >= API_MAX_DAYS) return null;
  const days = await liveTeeDays(c, n + 1);
  if (!days) return null;
  const day = days.days.find((d) => d.date === date);
  if (!day) return { date, asOf: days.at, slots: [] };
  if (day.status === "unavailable") throw new SiteApiError(`Site API tee times for ${date} unavailable`);
  return toDay(day, days.at);
}

/** GET /courses/{id}?days=N, no-store. Throws when the Site API cannot be reached; null for an unknown course. */
async function liveTeeDays(c: CourseData, n: number): Promise<{ days: SiteTeeDay[]; at: string } | null> {
  const id = apiIds.get(c) ?? (await fetchOne(c.facts.country, c.facts.region, c.facts.slug, false).then((x) => (x ? apiIds.get(x) : undefined)));
  if (id === undefined) return null;
  const s = await siteFetch<SiteCourse>(`/courses/${seg(id)}?days=${n}`, NO_STORE, { onUnreachable: "throw" });
  if (!s) return null;
  return { days: s.tee_days ?? [], at: s.generated_at ?? new Date().toISOString() };
}

/**
 * The first `n` days of tee times (course-local today first), fresh from the Site API: one no-store call. For the tee
 * sheet's quiet refresh when the browser shows a copy of the page it already had (Back / Forward). Days chat-v3
 * reports as "unavailable" are left out (the sheet keeps what it shows for them). Throws when unreachable.
 */
export async function getFirstTeeDays(c: CourseData, n: number): Promise<TeeTimeDay[] | null> {
  const count = Math.max(1, Math.min(n, API_MAX_DAYS));
  if (!useApi) {
    const today = todayAt(c.facts.timeZone);
    return Array.from({ length: count }, (_, i) => fixtureDay(c.facts.slug, addDays(today, i))).filter((d): d is TeeTimeDay => d !== null);
  }
  const days = await liveTeeDays(c, count);
  if (!days) return null;
  return days.days.map((d) => toDay(d, days.at)).filter((d): d is TeeTimeDay => d !== null);
}
