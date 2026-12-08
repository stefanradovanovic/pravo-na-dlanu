import type { Metadata } from "next";
import { AssemblyTour } from "./assembly-tour";

export const metadata: Metadata = {
  title: "Народна скупштина у 3Д",
  description: "Обилазак Велике сале, Централног хола и кабинета председника.",
};

export default function AssemblyTourPage() {
  return (
    <main className="tour-page">
      <h1>Народна скупштина у 3Д</h1>
      <AssemblyTour />
    </main>
  );
}
