import { SourceLink } from "@/components/source-link";
import Image from "next/image";
import { useState } from "react";
import type { HierarchyEntry } from "@/lib/institution-hierarchy";
import {
  localDirectorySource,
  localOfficeContact,
  localProfilesAccessDate,
  type LocalGovernmentProfile,
  type LocalPhoto,
} from "@/lib/local-government-profiles";
import { OfficeVisitDetails } from "./office-visit-details";

const accessDateLabel = new Intl.DateTimeFormat("sr-Cyrl-RS", {
  dateStyle: "long",
  timeZone: "UTC",
}).format(new Date(localProfilesAccessDate));

function PhotoImage({ photo }: { photo: LocalPhoto }) {
  const [failed, setFailed] = useState(false);
  return failed ? (
    <p className="prosecution-caption">Фотографија тренутно није доступна.</p>
  ) : (
    <Image
      src={photo.preview}
      alt={photo.caption}
      width={photo.width}
      height={photo.height}
      style={
        photo.focusX === undefined
          ? undefined
          : { objectPosition: `${photo.focusX}% 30%` }
      }
      unoptimized
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}

function PhotoCredit({ photo }: { photo: LocalPhoto }) {
  return (
    <>
      <SourceLink className="text-link" href={photo.source}>
        Фотографија · {photo.credit}
      </SourceLink>
      {photo.licenseUrl && (
        <>
          {" "}
          ·{" "}
          <SourceLink className="text-link" href={photo.licenseUrl}>
            {photo.license}
          </SourceLink>
        </>
      )}
    </>
  );
}

function LocalPhotograph({
  photo,
  assembly,
}: {
  photo: LocalPhoto;
  assembly: boolean;
}) {
  return (
    <figure
      className="judicial-photo local-place-photo"
      data-assembly={assembly || undefined}
    >
      <PhotoImage photo={photo} />
      <figcaption>
        <span className="block">{photo.caption}</span>
        <PhotoCredit photo={photo} />
      </figcaption>
    </figure>
  );
}

export function LocalPlaceDetails({
  office,
  profile,
}: {
  office: HierarchyEntry;
  profile?: LocalGovernmentProfile;
}) {
  const organ =
    office.level === "assembly"
      ? "assembly"
      : office.id.endsWith("-vece")
        ? "council"
        : "cabinet";
  const contact = profile && localOfficeContact(profile, organ);
  const leader = profile?.leader;
  const affiliation = leader?.party ?? leader?.civicGroup;
  const placePhoto = profile?.photo && (
    <LocalPhotograph photo={profile.photo} assembly={organ === "assembly"} />
  );
  return (
    <>
      {organ === "cabinet" &&
        (leader ? (
          <section
            className="judicial-visit local-leader"
            aria-label={leader.title}
          >
            {leader.portrait && (
              <div className="local-leader-portrait">
                <PhotoImage photo={leader.portrait} />
              </div>
            )}
            <div className="grid min-w-0 content-start gap-2">
              <div>
                <h3 className="prosecution-caption">{leader.title}</h3>
                <p className="font-semibold">{leader.name}</p>
              </div>
              <p>
                {leader.civicGroup ? "Група грађана" : "Странка"} ·{" "}
                {affiliation ? (
                  <SourceLink className="text-link" href={affiliation.source}>
                    {affiliation.name}
                  </SourceLink>
                ) : (
                  "Нема потврђеног податка"
                )}
              </p>
            </div>
            <div className="local-leader-sources grid gap-1 prosecution-caption">
              <p>
                <SourceLink className="text-link" href={leader.source}>
                  {leader.source === localDirectorySource
                    ? "Према адресару министарства"
                    : "Извор податка о функцији"}
                </SourceLink>{" "}
                · приступљено{" "}
                <time dateTime={localProfilesAccessDate}>
                  {accessDateLabel}
                </time>
              </p>
              {leader.portrait && (
                <p>
                  <PhotoCredit photo={leader.portrait} />
                </p>
              )}
            </div>
          </section>
        ) : (
          <p className="prosecution-caption">
            Нема потврђеног податка о особи која тренутно обавља ову функцију.
          </p>
        ))}
      {contact ? (
        <OfficeVisitDetails office={{ ...office, contact }}>
          {placePhoto ?? false}
        </OfficeVisitDetails>
      ) : (
        <>
          {placePhoto}
          <p className="prosecution-caption">
            Службени контакт за ово место није објављен у коришћеном адресару.
          </p>
        </>
      )}
    </>
  );
}
