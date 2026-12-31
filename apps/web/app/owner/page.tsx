import { headers } from "next/headers";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function OwnerPage() {
  if (process.env.NEXT_PUBLIC_TEMPO_PART_OWNER !== "1") return notFound();
  const { POST } = await import("../api/owner/route");
  const data = await POST.read(await headers());
  if (!data) notFound();
  const groups = [
    {
      title: "Build",
      rows: [
        ["Version", data.version],
        ["Commit", data.commit ?? "missing"],
      ],
    },
    { title: "Activity", rows: Object.entries(data.counts) },
    { title: "Parts", rows: data.parts.map((part) => [part.name, part.on ? "on" : "off"]) },
    { title: "Missing settings", rows: data.missing.map((name) => [name, "missing"]) },
  ];
  return (
    <main
      className="plain-sheet"
      lang="en"
      style={{ maxWidth: "56rem", margin: "auto", padding: "1.25rem", overflowWrap: "anywhere" }}
    >
      <h1 style={{ fontSize: "2rem", fontWeight: 700 }}>Owner overview</h1>
      <nav aria-label="Sections" style={{ display: "flex", flexWrap: "wrap", gap: "1rem" }}>
        {groups.map(({ title }) => (
          <a key={title} href={`#${title.split(" ")[0]}`} style={{ textDecoration: "underline" }}>
            {title}
          </a>
        ))}
      </nav>
      {groups.map(({ title, rows }) => (
        <section key={title}>
          <h2
            id={title.split(" ")[0]}
            tabIndex={-1}
            style={{ marginTop: "2rem", fontSize: "1.35rem", fontWeight: 600 }}
          >
            {title}
          </h2>
          <dl>
            {rows.map(([label, value]) => (
              <div
                key={label}
                style={{
                  display: "flex",
                  gap: "1rem",
                  justifyContent: "space-between",
                  paddingBlock: ".6rem",
                  borderBottom: "1px solid var(--tp-line)",
                }}
              >
                <dt>{label}</dt>
                <dd style={{ margin: 0, fontWeight: 600 }}>{value}</dd>
              </div>
            ))}
          </dl>
          {!rows.length && <p>None</p>}
        </section>
      ))}
    </main>
  );
}
