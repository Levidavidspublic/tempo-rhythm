import { type GuideName, guideText, parseGuide } from "./text";

export function GuideBody({ name }: { name: GuideName }) {
  const parsed = parseGuide(guideText(name));
  return (
    <article className="help-guide" data-guide={name}>
      {parsed.parts.map((part) => (
        <section key={part.heading}>
          <h2>{part.heading}</h2>
          {part.heading === "Do this first" ? (
            <ol>
              {part.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          ) : part.items.length ? (
            <ul>
              {part.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          ) : (
            <p>{part.body}</p>
          )}
        </section>
      ))}
    </article>
  );
}
