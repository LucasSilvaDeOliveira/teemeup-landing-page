"use client";

import Image from "next/image";
import Link from "next/link";
import { rememberCourse } from "@/components/CoursePrefill";
import type { CardData } from "@/lib/hub";

/**
 * Course card used by the hubs and by "Golf courses near ...": photo, name and place (with the distance when known).
 * `Heading` keeps the outline right: h3 under a section h2, h4 under a city h3.
 * A client-side link, so Back returns to the list from the browser's copy (no reload, no shimmer, state kept). No
 * prefetch: each prefetch of a course page would be a server render and a Site API call.
 * On click it hands its name, place and photo to the course page (rememberCourse), which shows them at once instead of
 * a shimmer while the course loads.
 */
export function CourseCard({ card, heading: Heading = "h3", hidden }: { card: CardData; heading?: "h3" | "h4"; hidden?: boolean }) {
  return (
    <Link
      className="near"
      href={card.href}
      hidden={hidden}
      prefetch={false}
      onClick={() => rememberCourse(card.href, { name: card.name, place: card.where, photo: card.photo })}
    >
      <div className="ph">
        {card.photo && <Image src={card.photo.url} alt={card.photo.alt} width={card.photo.width} height={card.photo.height} sizes="(min-width: 640px) 420px, 116px" />}
      </div>
      <div>
        <Heading className="near-name">{card.name}</Heading>
        <p>{card.place}</p>
      </div>
    </Link>
  );
}
