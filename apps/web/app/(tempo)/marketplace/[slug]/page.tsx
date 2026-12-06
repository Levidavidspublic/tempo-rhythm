import { notFound } from "next/navigation";
import { catalog } from "../catalog";
import { PluginDetail } from "./PluginDetail";

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const listing = catalog.find((item) => item.slug === slug);
  if (!listing) notFound();
  return <PluginDetail listing={listing} />;
}
