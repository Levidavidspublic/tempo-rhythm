import type { Writing } from "./parts/phoneapp/Day";
type Pending = NonNullable<Writing["pending"]>;
export function pendingSave(
	previous: Pending | undefined,
	draft: Omit<Pending, "id">,
	uuid: () => string,
): Pending {
	return previous ?? { ...draft, id: uuid() };
}
