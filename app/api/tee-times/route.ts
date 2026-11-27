import { getCourseInfo, getFirstTeeDays, getTeeTimes, teeTimeWindowDays } from "@/lib/courses";
import { addDays, todayAt, toDayView } from "@/lib/day-view";

/**
 * Tee times for one course, for the tee sheet on the course page. Never cached (work #25): every request calls the
 * Site API (no-store); only the course lookup behind it (id, booking window) uses the 5-minute course-data cache.
 * GET /api/tee-times?country=us&region=nc&slug=highland-creek-golf-club&date=2026-11-02 -> {day}: one day, for the
 *   date picker. Only dates inside the booking window are answered (capped at 7 days with the Site API).
 * GET /api/tee-times?country=us&region=nc&slug=highland-creek-golf-club&days=3 -> {days}: the first N days (today at
 *   the course first), one Site API call; the tee sheet's quiet refresh when the browser reuses a copy of the page.
 * Not for search engines (noindex, disallowed in robots.txt).
 */

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const headers = { "X-Robots-Tag": "noindex", "Cache-Control": "no-store" };
  const c = await getCourseInfo(q.get("country") ?? "", q.get("region") ?? "", q.get("slug") ?? "");
  if (!c) return Response.json({ error: "unknown course" }, { status: 404, headers });

  const n = q.get("days");
  if (n !== null) {
    if (!/^[1-7]$/.test(n)) return Response.json({ error: "bad days" }, { status: 400, headers });
    try {
      const days = await getFirstTeeDays(c, Number(n));
      return Response.json({ days: (days ?? []).map((d) => toDayView(c, d)) }, { headers });
    } catch {
      return Response.json({ error: "tee times unavailable" }, { status: 503, headers });
    }
  }

  const date = q.get("date") ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return Response.json({ error: "bad date" }, { status: 400, headers });
  const first = todayAt(c.facts.timeZone);
  const last = addDays(first, teeTimeWindowDays(c) - 1);
  if (date < first || date > last) return Response.json({ error: "outside the booking window", first, last }, { status: 422, headers });
  const day = await getTeeTimes(c, date);
  return Response.json({ day: day ? toDayView(c, day) : null }, { headers });
}
