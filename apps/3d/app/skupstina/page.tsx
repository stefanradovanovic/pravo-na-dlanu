"use client";

import { useEffect } from "react";
import { assemblyRoomFromHash } from "@/app/institucije/skupstina/use-chamber-view";
import { assemblyModelPath, liveAssemblyHref } from "@/lib/assembly-site";

export default function PreviousAssemblyPage() {
  useEffect(() => {
    const { hash, search } = window.location;
    const path = assemblyRoomFromHash(hash)
      ? assemblyModelPath
      : liveAssemblyHref();
    window.location.replace(path + search + hash);
  }, []);

  return (
    <main id="main" className="institution-page">
      <h1>Народна скупштина</h1>
      <p>
        <a className="text-link" href={liveAssemblyHref()}>
          Именик посланика
        </a>
        {" · "}
        <a className="text-link" href={assemblyModelPath}>
          Скупштина у 3Д
        </a>
      </p>
    </main>
  );
}
