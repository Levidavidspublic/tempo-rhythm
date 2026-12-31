// Like beta-flow-bundle, replace only the account adapter. Keep live controls,
// routing, first-use checks and fetch calls in the browser.
import { build, file, resolveSync } from "bun";
import { resolve } from "node:path";

const web = resolve(import.meta.dir, "../../apps/web");
const result = await build({
  entrypoints: [import.meta.path],
  target: "browser",
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [{
    name: "local-tester",
    setup(builder) {
      builder.onResolve({ filter: /^react(-dom)?\// }, ({ path }) => ({ path: resolveSync(path, web) }));
      // Rooms asks Next for its router, which only the real app provides.
      builder.onResolve({ filter: /^next\/navigation$/ }, () => ({ path: "router", namespace: "stand-in" }));
      builder.onLoad({ filter: /./, namespace: "stand-in" }, () => ({ loader: "js", contents: `
        export const useRouter = () => ({ push() {}, replace() {}, refresh() {}, back() {}, prefetch() {} });
        export const usePathname = () => location.pathname;
        export const useSearchParams = () => new URLSearchParams(location.search);
        export const useParams = () => ({});
        export const redirect = () => { throw Error("redirect"); };
        export const notFound = redirect;
      ` }));
      builder.onLoad({ filter: /jan-help-bundle\.ts$/ }, () => ({
        loader: "tsx",
        contents: `
          import {createRoot} from "react-dom/client";
          import {betaRoute} from "../../apps/web/components/flow/routes";
          import {LiveFlow} from "../../apps/web/components/flow/Auth";
          import {LocaleProvider} from "../../apps/web/components/providers/LocaleProvider";
          import {ThemeProvider} from "../../apps/web/components/providers/ThemeProvider";
          const root = createRoot(document.body);
          const push = history.pushState.bind(history);
          history.pushState = (...args) => { push(...args); render(); };
          function render() {
            if (!betaRoute(location.pathname)) throw Error("Screen unavailable in beta");
            root.render(
              <ThemeProvider><LocaleProvider><LiveFlow path={location.pathname} /></LocaleProvider></ThemeProvider>
            );
          }
          render();
        `,
      }));
      builder.onLoad({ filter: /flow\/adapter\.ts$/ }, () => ({
        loader: "ts",
        contents: `
          import { practice } from "./practice";
          // A reload restores the same tester. Only practice's account ID is fixed.
          function tester() {
            const random = crypto.randomUUID;
            try {
              crypto.randomUUID = () => "00000000-0000-4000-8000-000000000003";
              return practice();
            } finally {
              crypto.randomUUID = random;
            }
          }
          export function browserAdapter() {
            const { client, account } = tester();
            account.profile = { name: "Garden", onboardedAt: 1 };
            return {
              subscribe() { return () => {}; },
              async restore() { return {status: "approved", client, account}; }
            };
          }
        `,
      }));
      // The welcome guide is a sheet of its own size, so its classes keep their rules.
      builder.onLoad({ filter: /welcome\.module\.css$/ }, () => ({
        loader: "js", contents: 'export default new Proxy({}, { get: (_, name) => "welcome-" + String(name) });',
      }));
      builder.onLoad({ filter: /\.css$/ }, () => ({ loader: "js", contents: "" }));
    },
  }],
});
process.stdout.write(await result.outputs[0].text());
const styles = await build({ entrypoints: [resolve(web, "components/flow/flow.css")] });
const css = styles.outputs.find(file => file.path.endsWith(".css"));
if (!css) throw new AggregateError(styles.logs);
const guide = (await file(resolve(web, "components/parts/welcome/welcome.module.css")).text())
  .replace(/\.(wrap|page|tour|entry|point)\b/g, ".welcome-$1").replace(/:global\(([^()]*)\)/g, "$1").replace(/url\([^)]*\)/g, "none");
process.stdout.write(`\ndocument.head.appendChild(document.createElement("style")).textContent=${JSON.stringify(await css.text() + guide)};`);
