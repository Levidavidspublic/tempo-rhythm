import { notFound } from "next/navigation";

export default async function Page() {
  if (process.env.NEXT_PUBLIC_TEMPO_PART_EXPLAINERS !== "1") notFound();
  const { default: Player } = await import("@/components/parts/explainers/Player");
  return <Player />;
}
