import { build, resolveSync } from "bun";
import { resolve } from "node:path";

// Bundle the real mounted workspace with a controllable session source.
const result = await build({
  entrypoints: [import.meta.path],
  target: "browser",
  // As in the app, no name of the code becomes one of the window: React has a dispatchEvent of its own.
  format: "iife",
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [
    {
      name: "beta-session",
      setup(build) {
        const web = resolve(import.meta.dir, "../../apps/web");
        build.onResolve({ filter: /^react(-dom)?\// }, ({ path }) => ({
          path: resolveSync(path, web),
        }));
        build.onLoad({ filter: /beta-flow-bundle\.ts$/ }, () => ({
          loader: "tsx",
          contents: `
          import {createRoot} from "react-dom/client";
          import {LiveFlow} from "../../apps/web/components/flow/Auth";
          import {LocaleProvider} from "../../apps/web/components/providers/LocaleProvider";
          import {ThemeProvider} from "../../apps/web/components/providers/ThemeProvider";
          const original = window.fetch;
          window.fetch = (url, init) => {
            if (url === "/api/flow/coach") {
              const { op, owner, version } = JSON.parse(init.body);
              if (op === "first_words") return Promise.resolve(Response.json({ owner, version, allowed: true }));
            }
            return original(url, init);
          };
          createRoot(document.body).render(
            <ThemeProvider><LocaleProvider><LiveFlow path="/settings" /></LocaleProvider></ThemeProvider>
          );
        `,
        }));
        build.onLoad({ filter: /flow\/adapter\.ts$/ }, () => ({
          loader: "ts",
          contents: `
          import { practice } from "./practice";
          function session(name) {
            const {client, account} = practice();
            account.profile = {name, onboardedAt: 1};
            account.user.email = name + "@example.com";
            account.access.isAdmin = true;
            return {status:"approved", client, account};
          }
          export function browserAdapter() {
            const a = session("Alice"), b = session("Bea");
            if (window.holdSave) {
              a.client.account = async () => a.account;
              window.writes = [];
              a.client.updateProfile = async (_, {name}) => {
                window.writes.push(name);
                if (window.writes.length === 1 && await new Promise(resolve => window.finishSave = resolve))
                  throw Error();
                a.account.profile = {...a.account.profile, name};
                return a.account.profile;
              };
            }
            let calls = 0;
            return {
              subscribe(fn) { window.switchOwner = fn; },
              async restore() {
                if (window.holdSave) return window.locked ? {status:"signedOut"} : a;
                if (++calls === 1) return a;
                if (calls === 2) return new Promise(resolve => window.late = () => resolve(a));
                return b;
              }
            };
          }
        `,
        }));
        build.onLoad({ filter: /\.css$/ }, () => ({ loader: "js", contents: "" }));
      },
    },
  ],
});
process.stdout.write(await result.outputs[0].text());
