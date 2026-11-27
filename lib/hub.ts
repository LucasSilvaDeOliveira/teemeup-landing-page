import { APP, HUB_MIN_COURSES, coursePath, indexingAllowed } from "./config";
import { indexabilityProblems, isListed, type CourseData } from "./course-data";
import { listCourses } from "./courses";
import { bobLink, openSlots } from "./derive";
import { regionName, regionPath } from "./regions";

/**
 * Hub (list) pages: everything is computed from the same course data as the course pages.
 * Cards use `listedCourses` (complete enough to open). Indexing still uses `publishedCourses`,
 * so a missing description source keeps the page noindex without emptying the hub.
 */

export type CardData = {
  href: string;
  name: string;
  place: string;
  /** "City, ST" without the distance: what the course page prefills from this card (components/CoursePrefill). */
  where: string;
  photo: CourseData["facts"]["photos"][number] | null;
};

export async function publishedCourses(): Promise<CourseData[]> {
  return (await listCourses()).filter((c) => indexabilityProblems(c).length === 0);
}

/** Courses the hubs and nearby links show. See `isListed`. */
export async function listedCourses(): Promise<CourseData[]> {
  return (await listCourses()).filter(isListed);
}

/** Card for one course: name and place, plus the distance when the page knows where the golfer is looking from. */
export function courseCard(c: CourseData, distanceMiles: number | null = null): CardData {
  const f = c.facts;
  const dist = distanceMiles !== null ? ` · ${distanceMiles < 10 ? distanceMiles.toFixed(1) : Math.round(distanceMiles)} miles away` : "";
  const where = coursePlace(c);
  return { href: coursePath(f), name: f.name, place: `${where}${dist}`, where, photo: f.photos[0] ?? null };
}

/** "City, ST", as the course page's hero shows it. */
export function coursePlace(c: CourseData) {
  return `${c.facts.city}, ${c.facts.region.toUpperCase()}`;
}

/** Groups keep the data order of first appearance; courses inside a group are sorted by name. */
export function groupBy<T extends CourseData>(courses: T[], key: (c: T) => string): { key: string; courses: T[] }[] {
  const m = new Map<string, T[]>();
  for (const c of courses) m.set(key(c), [...(m.get(key(c)) ?? []), c]);
  return [...m.entries()].map(([k, list]) => ({ key: k, courses: list.sort((a, b) => a.facts.name.localeCompare(b.facts.name)) }));
}

/** "Charlotte", "Charlotte and Concord", "Charlotte, Concord and 3 more cities". */
export function placeList(names: string[]) {
  const u = [...new Set(names)];
  if (u.length <= 1) return u[0] ?? "";
  if (u.length === 2) return `${u[0]} and ${u[1]}`;
  return `${u[0]}, ${u[1]} and ${u.length - 2} more ${u.length - 2 === 1 ? "city" : "cities"}`;
}

/** "Ask Bob" link from a list page (no course): q, src=landing, ref = the list page path. */
export function hubChatLink(q: string, ref: string) {
  return bobLink(APP.chatBaseUrl, { q, ref });
}

/**
 * Questions for Bob on a hub. Not tied to one city: "near me" on the all-courses hub, the state name on a state hub.
 * Relative wording ("tomorrow", "this weekend"), same reasoning as on the course page. Fixed text, not Site API data, so
 * the hubs draw them at once (no shimmer, nothing to wait for); Bob checks live availability when asked.
 */
export function hubPrompts(area: string | null): string[] {
  const where = area ? `in ${area}` : "near me";
  return [
    `Find a tee time ${where} tomorrow`,
    `What is the cheapest tee time ${where} this weekend?`,
    `Find a morning tee time for 4 players ${where}`,
    area ? `Which ${area} courses have afternoon tee times today?` : "Which courses near me have afternoon tee times today?",
  ];
}

/** Courses ordered by the first day with open times, then by how many times are open that day. */
export function byAvailability(courses: CourseData[]): CourseData[] {
  const key = (c: CourseData) => {
    const d = c.ops.teeTimes.find((x) => openSlots(x).length > 0);
    return d ? { date: d.date, n: openSlots(d).length } : { date: "9999", n: 0 };
  };
  return [...courses].sort((a, b) => key(a).date.localeCompare(key(b).date) || key(b).n - key(a).n || a.facts.name.localeCompare(b.facts.name));
}

export const slugify = (x: string) => x.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Text for the development banner (NEXT_PUBLIC_SHOW_GATE=1). */
export function hubGateText(publishedCount: number) {
  if (hubIndexable(publishedCount)) return "Hub gate: indexable";
  const why = [!indexingAllowed && "site-wide noindex", publishedCount < HUB_MIN_COURSES && `${publishedCount} published, minimum ${HUB_MIN_COURSES}`].filter(Boolean);
  return `Hub gate: noindex (${why.join("; ")})`;
}

export function hubIndexable(publishedCount: number) {
  return indexingAllowed && publishedCount >= HUB_MIN_COURSES;
}

/** States with listed courses, largest first. `publishedCount` is what the index gate uses. */
export async function listRegions() {
  const courses = await listedCourses();
  const published = new Set(await publishedCourses());
  return groupBy(courses, (c) => `${c.facts.country}/${c.facts.region}`)
    .map((g) => {
      const { country, region } = g.courses[0].facts;
      const cities = groupBy(g.courses, (c) => c.facts.city).sort((a, b) => b.courses.length - a.courses.length || a.key.localeCompare(b.key));
      return {
        country,
        region,
        name: regionName(country, region),
        path: regionPath(country, region),
        courses: g.courses,
        publishedCount: g.courses.filter((c) => published.has(c)).length,
        cities,
      };
    })
    .sort((a, b) => b.courses.length - a.courses.length || a.name.localeCompare(b.name));
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Data for the location filter: countries, their states and cities, with live counts of published courses. */
export async function locationTree() {
  const regions = await listRegions();
  const countries = [...new Set(regions.map((r) => r.country))];
  return countries.map((code) => ({
    code,
    name: code === "us" ? "United States" : code.toUpperCase(),
    states: regions
      .filter((r) => r.country === code)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((r) => ({ code: r.region, name: r.name, path: r.path, count: r.courses.length, cities: r.cities.map((g) => ({ id: slugify(g.key), name: g.key, count: g.courses.length })).sort((a, b) => a.name.localeCompare(b.name)) })),
  }));
}
