import { notFound } from "next/navigation";

export default async function Page() {
  if (process.env.NEXT_PUBLIC_TEMPO_PART_OFFLINE === "1") {
    const { default: Offline } = await import("../../components/parts/offline/Offline");
    return <Offline />;
  }
  notFound();
}
