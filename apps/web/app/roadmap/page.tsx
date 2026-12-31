import { notFound } from "next/navigation";

export default async function RoadmapPage() {
  if (process.env.NEXT_PUBLIC_TEMPO_PART_ROADMAP !== "1") return notFound();
  const { coming } = await import("../../lib/parts/roadmap/coming");

  return (
    <main className="min-h-dvh bg-cream px-5 py-12 text-ink sm:py-20">
      <div className="mx-auto max-w-2xl">
        <header className="mb-10 flex items-center justify-between border-b border-line pb-4">
          <a className="text-xl font-semibold underline underline-offset-4" href="/">
            Tempo
          </a>
          <span>Roadmap</span>
        </header>
        <h1 className="font-serif text-4xl sm:text-6xl">What is coming</h1>
        <ol className="mt-10 space-y-8">
          {coming.map(([when, plan]) => (
            <li key={when} className="border-s-2 border-tempo-orange ps-5">
              <h2 className="mb-2 font-serif text-3xl">{when}</h2>
              <p className="text-lg leading-relaxed">{plan}</p>
            </li>
          ))}
        </ol>
      </div>
    </main>
  );
}
