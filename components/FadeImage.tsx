"use client";

import { useState, type ComponentProps } from "react";
import Image from "next/image";

/**
 * next/image that marks itself `data-loaded` once the file has loaded (also when it loaded before hydration), so CSS
 * can fade it in instead of the photo popping in after the text (see `.backdrop img` in globals.css). Without
 * JavaScript the <noscript> rule in app/layout.tsx shows it as is.
 * An image the browser already has (`complete` when it is attached, e.g. the hero photo the prefilled skeleton just
 * showed) is marked at once, before the first paint, so the swap from skeleton to course does not fade it again.
 */
export function FadeImage(props: ComponentProps<typeof Image>) {
  const [loaded, setLoaded] = useState(false);
  return (
    <Image
      {...props}
      ref={(el) => {
        if (el?.complete && el.naturalWidth > 0) el.setAttribute("data-loaded", "");
      }}
      data-loaded={loaded ? "" : undefined}
      onLoad={() => setLoaded(true)}
    />
  );
}

/**
 * Hero photo behind the top of the course page, positioned against .page and painted under the header (see .backdrop
 * in globals.css). Used by the course body and, with the list card's photo, by its prefilled skeleton.
 */
export function Backdrop({ photo }: { photo: { url: string; alt: string } }) {
  return (
    <div className="backdrop">
      <FadeImage src={photo.url} alt={photo.alt} fill priority sizes="100vw" />
    </div>
  );
}
