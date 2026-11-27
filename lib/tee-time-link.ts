/**
 * The link a tee-time card opens (work #67): course, course_name, date, time and players travel as their own params,
 * and q says the same facts in one sentence, because the web app reads only q today. No imports, so the client tee
 * sheet can use it too.
 */

/**
 * Every link into the v3 web app (Ask Bob, tee-time cards, question pills) opens in a new tab (work #68), so the
 * landing tab stays on its page. Spread on the <a>: `<a href={url} {...WEB_APP_TAB}>`. No nofollow (SEO unchanged);
 * no noreferrer, so the web app still sees the landing page as the referrer.
 */
export const WEB_APP_TAB = { target: "_blank", rel: "noopener" } as const;

/**
 * Opens a web app link in a new tab from code. Call it directly inside the click/submit handler (never after an
 * await), so browsers count it as a user action and the popup blocker lets it through.
 */
export function openWebApp(url: string) {
  window.open(url, "_blank", "noopener");
}

/**
 * "Book the 1:00 PM tee time at Oak Valley Golf Club in Beaumont, CA on Friday, November 27". The city and state stop
 * Bob from asking "which location?" when two clubs share a name (two "Oak Valley Golf Club"s: CA and NC).
 * Players are added by withPlayers().
 */
export function teeTimeQ(courseName: string, where: string, dateLabel: string, timeLabel: string) {
  return `Book the ${timeLabel} tee time at ${courseName}${where ? ` in ${where}` : ""} on ${dateLabel}`;
}

/**
 * The card's server-built link with the players filter the golfer picked: players right after time, and
 * " for 2 players" at the end of q. players 0 ("Any") returns the link unchanged, so the server HTML and the first
 * client render match.
 */
export function withPlayers(href: string, players: number) {
  if (!(players > 0)) return href;
  const u = new URL(href);
  const who = ` for ${players} player${players === 1 ? "" : "s"}`;
  const out = new URLSearchParams();
  for (const [k, v] of u.searchParams) {
    if (k === "players") continue;
    out.append(k, k === "q" ? v + who : v);
    if (k === "time") out.append("players", String(players));
  }
  if (!out.has("players")) out.append("players", String(players));
  u.search = out.toString();
  return u.toString();
}
