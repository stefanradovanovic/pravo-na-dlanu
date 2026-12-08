import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export default function ModelsPage() {
  return (
    <main className="institution-page">
      <h1>3Д модели</h1>
      <Link className={buttonVariants()} href="/skupstina">
        Народна скупштина
      </Link>
    </main>
  );
}
