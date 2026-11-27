/**
 * App store links. The ONLY place that reads NEXT_PUBLIC_PLAY_STORE_URL and NEXT_PUBLIC_APP_STORE_URL.
 *
 * NEXT_PUBLIC_ values are inlined when the site is BUILT, so the hosting/deploy environment needs both variables too;
 * changing them later needs a rebuild. An empty or non-http(s) value gives null, and that store's button is hidden
 * (we never render href="#" or an empty href).
 */
function storeUrl(value: string | undefined): string | null {
  const v = (value ?? "").trim();
  return /^https?:\/\/\S+$/i.test(v) ? v : null;
}

// Written out in full (not process.env[name]) so Next.js can inline them at build time.
export const playStoreUrl: string | null = storeUrl(process.env.NEXT_PUBLIC_PLAY_STORE_URL);
export const appStoreUrl: string | null = storeUrl(process.env.NEXT_PUBLIC_APP_STORE_URL);

/** App Store numeric id taken from the App Store URL (".../id6763700956"), for the Safari smart app banner. */
export const appStoreId: string | null = appStoreUrl?.match(/\/id(\d+)(?:[/?#]|$)/)?.[1] ?? null;

export type StoreLinks = { appStoreUrl: string | null; playStoreUrl: string | null };

export const storeLinks: StoreLinks = { appStoreUrl, playStoreUrl };
