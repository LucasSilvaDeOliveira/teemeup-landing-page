# Agent rules — teemeup-landing-page-main

These rules apply to every coding agent working in this repo: Claude, Cursor, Codex, Copilot or any other.

## SEO / GEO protection

**Rule:** No agent may add, change or remove SEO or GEO behaviour in this project without explicit approval
from **Nivas** or an **admin in the Teemeup room**. Approval must be given for the specific change; approval for
one change does not cover the next one.

- **SEO** = how search engines crawl, index and show the site.
- **GEO** = generative engine optimization: how AI answer engines (ChatGPT, Gemini, Perplexity, Google AI
  Overviews, …) read and quote the site — `llms.txt`, the Markdown course pages, structured data (JSON-LD) and
  content written for AI answers.

### Protected list (real paths in this repo)

| Area | Files / what |
|---|---|
| Page titles and descriptions (`metadata` / `generateMetadata`) | `app/layout.tsx` (`export const metadata`, site title + description), `app/courses/page.tsx`, `app/courses/[country]/[region]/page.tsx`, `app/courses/[country]/[region]/[slug]/page.tsx` (all `generateMetadata`) |
| Canonical / alternates | `alternates` in the 3 `generateMetadata` functions above; `absoluteUrl()` and `siteUrl` in `lib/config.ts`; canonical note in `components/HubCourseList.tsx` (`/courses?state=…` canonicals to `/courses`) |
| Open Graph / Twitter tags | `openGraph` and `twitter` in `app/courses/[country]/[region]/[slug]/page.tsx` |
| JSON-LD / structured data | `lib/seo.ts` (`courseJsonLd`, `hubJsonLd`, `jsonLdString`); the `<script type="application/ld+json">` blocks in `app/courses/page.tsx`, `app/courses/[country]/[region]/page.tsx`, `app/courses/[country]/[region]/[slug]/page.tsx` |
| Sitemap | `app/sitemap.ts` |
| Robots | `app/robots.ts` (allow `/`, disallow `/api/`, sitemap link) |
| llms.txt and Markdown pages (GEO) | `app/llms.txt/route.ts`; `app/courses/[country]/[region]/[slug]/index.md/route.ts`; `courseMarkdown()` in `lib/seo.ts` |
| SEO helper modules | `lib/seo.ts`, `lib/hub.ts` (published/listed courses, `hubIndexable`, `hubGateText`, `slugify`, hub prompts and grouping) |
| State / city hub pages | `app/courses/page.tsx` (all-courses hub, `?state=&city=` filter), `app/courses/[country]/[region]/page.tsx` (state hub), `components/HubPage.tsx`, `components/HubCourseList.tsx`, `HUB_MIN_COURSES` in `lib/config.ts` |
| Route paths, slugs, redirects | the folder structure under `app/courses/**`; `coursePath()` in `lib/config.ts`; `regionPath()` / `regionName()` in `lib/regions.ts`; `slugify()` in `lib/hub.ts`; slug handling in `lib/courses.ts`; the `/` → `/courses` redirect in `app/page.tsx` |
| H1 and heading order | `<h1>` in `app/courses/[country]/[region]/[slug]/page.tsx`, `components/HubPage.tsx`, `components/CoursePrefill.tsx`, `components/Skeletons.tsx` (prefill H1); the order of `h2`/`h3` sections on these pages |
| Image alt text | `photos[].alt` built in `lib/courses.ts` (live: course name) and `lib/fixtures.ts`; `alt=` in `components/FadeImage.tsx`, `components/CourseCard.tsx`, `components/SiteChrome.tsx`, `components/Skeletons.tsx` |
| Indexing / noindex gate | `indexingAllowed` in `lib/config.ts` (`NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_NOINDEX`); the `X-Robots-Tag: noindex` header in `next.config.ts`; `robots: { index, follow }` in the 3 `generateMetadata` functions; `indexabilityProblems` / `isIndexable` / `isListed` in `lib/course-data.ts`; `X-Robots-Tag` in `app/api/tee-times/route.ts` |
| Revalidate / caching that crawlers see | `export const revalidate` in `app/sitemap.ts` and `app/llms.txt/route.ts`; `Cache-Control` / `s-maxage` on `index.md` and `api/tee-times`; `next.revalidate` / fetch freshness in `siteFetch` in `lib/courses.ts` |
| Brand text used in titles | `BRAND.name` / `BRAND.tagline` in `lib/config.ts` |

If you find another file that affects any of the above, treat it as protected too.

### What to do

1. **Before** you edit, check whether the task would touch anything in the protected list — directly or as a
   side effect (for example: renaming a field that feeds `alt` text, changing a slug helper, moving a route,
   changing what `indexabilityProblems` returns, reordering headings, changing a fetch's revalidate).
   **A side effect counts as a change.**
2. If it would: **stop** and ask in the Teemeup room. Say:
   - the file(s),
   - the exact change (before → after),
   - why it is needed.
3. **Wait** for explicit approval from Nivas or a room admin. Do not make the change "for now" or behind a flag.
4. Bug fixes that leave the SEO/GEO output **exactly the same** (same HTML head, JSON-LD, sitemap, robots,
   llms.txt, index.md, URLs, H1/headings, alt text, indexing headers) are allowed without approval — but say so in
   your report: "Touched protected file X; SEO/GEO output unchanged because …".
5. In every report, list any protected file you touched, or write "No protected SEO/GEO files touched."

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
