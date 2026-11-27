import type { NextConfig } from "next";

// Same rule as `indexingAllowed` in lib/config.ts (kept inline: next.config is evaluated outside the app bundle).
const indexingAllowed = (process.env.NEXT_PUBLIC_SITE_URL ?? "").trim() !== "" && process.env.NEXT_PUBLIC_NOINDEX !== "1";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // This folder is the app root. Without it Next looks for lockfiles above it (a stray one in the home folder) and warns.
  turbopack: { root: __dirname },
  experimental: {
    // In-site links are next/link (client navigation). Browser Back/Forward always reuses the client copy of a page;
    // this also lets a link back to a page seen in the last 5 minutes (e.g. the "Courses" crumb) reuse it instead of
    // asking the server again. Same 5 minutes as the Site API fetch cache (lib/courses.ts), so the data is no older.
    staleTimes: { dynamic: 300 },
  },
  async headers() {
    return indexingAllowed ? [] : [{ source: "/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex" }] }];
  },
  images: {
    formats: ["image/avif", "image/webp"],
    // Fixture banners use courserev-cdn. Live Site API photos use foretee-cdn. Same bucket host.
    remotePatterns: [
      { protocol: "https", hostname: "storage.googleapis.com", pathname: "/courserev-cdn/**" },
      { protocol: "https", hostname: "storage.googleapis.com", pathname: "/foretee-cdn/**" },
    ],
  },
};

export default nextConfig;
