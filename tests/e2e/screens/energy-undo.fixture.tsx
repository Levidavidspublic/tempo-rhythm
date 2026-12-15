// Bundle the real board for a browser without a signed-in account or a live mutation.
import { resolve } from "node:path";

const web = resolve("apps/web");
const bundle = await Bun.build({
	entrypoints: [import.meta.path],
	target: "browser",
	define: { "process.env": "{}", "process.env.NODE_ENV": '"test"' },
	plugins: [
		{
			name: "energy-undo",
			setup(builder) {
				builder.onLoad({ filter: /energy-undo\.fixture\.tsx$/ }, () => ({
					loader: "tsx",
					contents: `
          import { createRoot } from "react-dom/client";
          import { EnergyBoard } from "@/components/tasks-energy/EnergyBoard";
          createRoot(document.getElementById("app")).render(<EnergyBoard />);
        `,
				}));
				builder.onResolve(
					{
						filter:
							/^(convex\/react|next\/navigation|@\/convex\/_generated\/api|@\/components\/providers\/LocaleProvider)$/,
					},
					({ path }) => ({ path, namespace: "fixture" }),
				);
				builder.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({
					loader: "js",
					contents: `
          export const useLocale = () => ({ lang: "en" });
          export const usePathname = () => "/tasks/energy";
          export const useRouter = () => ({});
          export const useSearchParams = () => new URLSearchParams();
          export const useConvexAuth = () => ({ isAuthenticated: true });
          export const api = { users: {getProfile: "profile"}, tasks: {list: "list", remove: "remove", restore: "restore"} };
          const tasks = [{_id: "one", title: "Read", status: "todo", priority: "medium"}];
          export const useQuery = key => key === "profile" ? {} : tasks;
          export const useMutation = key => async () => {
            if (key === "remove" && document.body.dataset.delay) {
              await new Promise(resolve => setTimeout(resolve, Number(document.body.dataset.delay)));
            }
            if (key === "restore") document.body.dataset.restored = "yes";
            return {success: true, undoUntilMs: Date.UTC(2026, 0, 1, 12, 5)};
          };
        `,
				}));
				builder.onResolve({ filter: /^react(-dom)?(\/|$)/ }, ({ path }) => ({
					path: Bun.resolveSync(path, web),
				}));
				builder.onResolve({ filter: /^@\// }, ({ path }) => ({
					path: Bun.resolveSync(
						resolve(path.startsWith("@/convex/") ? "." : web, path.slice(2)),
						web,
					),
				}));
			},
		},
	],
});
if (!bundle.success) throw new AggregateError(bundle.logs);
process.stdout.write(await bundle.outputs[0].text());
