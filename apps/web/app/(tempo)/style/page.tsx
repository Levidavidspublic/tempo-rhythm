import { notFound } from "next/navigation";

// The approved Workspace renders Writing tools. No independent page or data endpoint.
export default function Page() {
  if (process.env.NEXT_PUBLIC_TEMPO_PART_STYLE !== "1") notFound();
  return <p>Writing tools open in the Workspace.</p>;
}
