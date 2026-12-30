import { MEDICINE_LINES } from "../web/lib/ai/dose";

export function Medicine({ announce = true }: { announce?: boolean }) {
	return (
		<p
			role={announce ? "alert" : undefined}
			lang="en"
			dir="ltr"
			style={{ whiteSpace: "pre-line", fontSize: 19, lineHeight: 1.55 }}
		>
			{MEDICINE_LINES.split(/\b(101)\b/).map((part, i) =>
				i % 2 ? (
					<a
						key={part}
						href={"tel:" + part}
						style={{
							display: "inline-flex",
							alignItems: "center",
							justifyContent: "center",
							minWidth: 44,
							minHeight: 44,
							textDecoration: "underline",
						}}
					>
						{part}
					</a>
				) : (
					part
				),
			)}
		</p>
	);
}
