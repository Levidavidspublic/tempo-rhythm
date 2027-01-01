import { notFound } from "next/navigation";

export default async function Page() {
  if (process.env.NEXT_PUBLIC_TEMPO_PART_PLANS === "1") {
    const { default: Plans } = await import("@/components/parts/plans/Plans");
    return <Plans />;
  }
  notFound();
}
