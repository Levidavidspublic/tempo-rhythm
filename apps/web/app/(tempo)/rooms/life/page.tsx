import { notFound } from "next/navigation";

export default async function Page() {
  if (process.env.NEXT_PUBLIC_TEMPO_PART_ROOMS === "1") {
    const { default: Rooms } = await import("@/components/parts/rooms/Rooms");
    return <Rooms />;
  }
  notFound();
}
