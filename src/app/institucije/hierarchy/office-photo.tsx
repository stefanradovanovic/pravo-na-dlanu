"use client";

import Image from "next/image";
import { ExternalLink } from "lucide-react";
import { useState } from "react";
import photos from "../../../../content/judicial-building-photos.json";
import photoLinks from "../../../../content/judicial-building-photo-links.json";

const buildings = new Map(
  photos.flatMap((photo) => photo.offices.map((id) => [id, photo] as const)),
);
const originals = new Map(
  photoLinks.flatMap((photo) =>
    photo.offices.map((id) => [id, photo] as const),
  ),
);

type SourcePhoto = {
  source: string;
  preview?: string;
  width: number;
  height: number;
  sourcePage?: string;
  credit?: string;
  caption?: string;
};

function InstitutionPhoto({
  photo,
  name,
}: {
  photo: SourcePhoto;
  name: string;
}) {
  const [src, setSrc] = useState<string | null>(photo.preview ?? photo.source);
  return (
    <figure className="judicial-photo">
      {src === null ? (
        <p className="prosecution-caption">
          Фотографија тренутно није доступна.
        </p>
      ) : (
        <Image
          src={src}
          width={photo.width}
          height={photo.height}
          alt={photo.caption ?? `Зграда институције — ${name}`}
          unoptimized
          referrerPolicy="no-referrer"
          onError={() => setSrc(src === photo.source ? null : photo.source)}
        />
      )}
      <figcaption>
        {photo.caption && <span className="block">{photo.caption}</span>}
        <a
          className="text-link"
          href={photo.source}
          target="_blank"
          rel="noopener noreferrer"
        >
          Оригинална фотографија{" "}
          <ExternalLink className="inline" size={13} aria-hidden="true" />
          <span className="sr-only"> · нова картица</span>
        </a>
        {photo.sourcePage && (
          <>
            {" "}
            ·{" "}
            <a
              className="text-link"
              href={photo.sourcePage}
              target="_blank"
              rel="noopener noreferrer"
            >
              {photo.credit ?? "Извор фотографије"}
            </a>
          </>
        )}
      </figcaption>
    </figure>
  );
}

export function OfficePhoto({
  officeId,
  name,
}: {
  officeId: string;
  name: string;
}) {
  const photo = buildings.get(officeId);
  if (!photo) {
    const original = originals.get(officeId);
    return original ? (
      <InstitutionPhoto key={original.source} photo={original} name={name} />
    ) : null;
  }
  return (
    <figure className="judicial-photo">
      <Image
        src={photo.src}
        unoptimized
        width={photo.width}
        height={photo.height}
        alt={photo.caption}
      />
      <figcaption>
        <span className="block">{photo.caption}</span>
        <a
          className="text-link"
          href={photo.source}
          target="_blank"
          rel="noopener noreferrer"
        >
          Фотографија · {photo.author}
        </a>
        {" · "}
        <a
          className="text-link"
          href={photo.licenseUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          {photo.license}
        </a>
      </figcaption>
    </figure>
  );
}
