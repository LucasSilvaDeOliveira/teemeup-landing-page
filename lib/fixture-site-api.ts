import type { CourseData } from "./course-data";
import type { SiteCourse, SiteCourseList, SiteNearby, SiteTeeDay } from "./courses";
import { milesBetween } from "./derive";
import { cottonwood, highlandCreek, theDivide, tradition, waterford } from "./fixtures";
import { SNAPSHOT_AS_OF, TEE_TIMES } from "./fixture-tee-times";

/**
 * EXAMPLE SITE API RESPONSES with chat-v3's wire shape (room messages #390, #416, #418), built from the curated fixtures.
 * Served instead of the network when SITE_API_URL=fixtures, so the whole Site API path (mapping included) runs offline.
 * Like the real API, it carries no designer, photos, policies, updated_at or description_source.
 * Ids are made up. Tee days are the first days of the 3-11 Nov snapshot, not "today". Every day is "ready" or "empty".
 */

const CURATED: CourseData[] = [highlandCreek, tradition, theDivide, waterford, cottonwood];
const ID: Record<string, string> = Object.fromEntries(CURATED.map((c, i) => [c.facts.slug, `00000000-0000-4000-8000-${String(101 + i).padStart(12, "0")}`]));

function teeDays(slug: string, days: number): SiteTeeDay[] {
  return Object.keys(TEE_TIMES[slug] ?? {})
    .sort()
    .slice(0, days)
    .map((date): SiteTeeDay => {
      const slots = TEE_TIMES[slug][date].map(([time, price, spots]) => ({ time, price, currency: "USD", price_display: `$${price.toFixed(2)}`, spots, holes: 18 }));
      return {
        date,
        as_of: `${SNAPSHOT_AS_OF}T12:00:00+00:00`,
        status: slots.length ? "ready" : "empty",
        message: slots.length ? "" : "No open tee times for this date.",
        currency: "USD",
        slots,
      };
    });
}

function nearby(c: CourseData): SiteNearby[] {
  return c.teemeup.nearby
    .map((slug) => CURATED.find((x) => x.facts.slug === slug))
    .filter((x): x is CourseData => Boolean(x))
    .map((n) => ({
      id: ID[n.facts.slug],
      slug: n.facts.slug,
      country: n.facts.country,
      region: n.facts.region,
      name: n.facts.name,
      city: n.facts.city,
      distance_km: c.facts.geo && n.facts.geo ? Math.round(milesBetween(c.facts.geo, n.facts.geo) * 1.609344 * 10) / 10 : null,
    }));
}

function wire(c: CourseData, days: number): SiteCourse {
  const f = c.facts;
  return {
    id: ID[f.slug],
    slug: f.slug,
    country: f.country,
    region: f.region,
    city: f.city,
    name: f.name,
    address: {
      street: f.address.street,
      postal_code: f.address.postalCode,
      full: `${f.address.street}, ${f.city}, ${f.region.toUpperCase()} ${f.address.postalCode}`,
    },
    phone: f.phone,
    website: f.website,
    geo: f.geo,
    time_zone: f.timeZone,
    holes: f.holes,
    description: f.description,
    photo_url: null,
    logo_url: f.logoUrl,
    theme: null,
    app_link: null,
    booking: { provider: "courserev", courserev_id: String(ID[f.slug]).slice(-3), api_version: "v2" },
    booking_window_days: c.ops.policies.bookingWindowDays ?? 14,
    max_players: c.ops.policies.maxPlayers ?? 4,
    has_tee_times: Object.keys(TEE_TIMES[f.slug] ?? {}).length > 0,
    tee_days: teeDays(f.slug, days),
    nearby: nearby(c),
  };
}

const GENERATED_AT = `${SNAPSHOT_AS_OF}T12:00:00Z`;

/** Answer one Site API path ("/courses?days=3", "/courses/{id}?days=2", "/courses/by-slug/us/nc/x"), or null (404). */
export function fixtureSiteApi(path: string): SiteCourseList | SiteCourse | null {
  const url = new URL(path, "http://fixture.local");
  const days = Math.max(0, Math.min(7, Number(url.searchParams.get("days") ?? 3) || 0));
  const parts = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
  if (parts[0] !== "courses") return null;
  if (parts.length === 1) {
    const courses = CURATED.map((c) => wire(c, days));
    return { generated_at: GENERATED_AT, days, total: courses.length, courses };
  }
  if (parts[1] === "by-slug" && parts.length === 5) {
    const [, , country, region, slug] = parts;
    const c = CURATED.find((x) => x.facts.country === country && x.facts.region === region && x.facts.slug === slug);
    return c ? wire(c, days) : null;
  }
  if (parts.length === 2) {
    const c = CURATED.find((x) => String(ID[x.facts.slug]) === parts[1]);
    return c ? wire(c, days) : null;
  }
  return null;
}
