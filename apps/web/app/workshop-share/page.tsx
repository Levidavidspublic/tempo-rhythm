import { notFound } from "next/navigation";
export default async function Page() {
  if (process.env.NEXT_PUBLIC_TEMPO_PART_WORKSHOP !== "1") notFound();
  const {default: ReadOnly} = await import("@/components/parts/workshop/Preview");
  return <ReadOnly />;
}
