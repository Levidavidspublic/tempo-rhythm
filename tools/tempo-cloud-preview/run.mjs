import {execFileSync, spawnSync} from "node:child_process";
import {lstat, mkdtemp, readFile, realpath} from "node:fs/promises";
import {createRequire} from "node:module";
import {tmpdir} from "node:os";
import {isAbsolute, join, resolve} from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";

const repo = "Levidavidspublic/tempo-rhythm";
export const journeys = {
  notes: "insforge-notes-persistence.spec.ts",
  onboarding: "insforge-onboarding.spec.ts",
};
const fail = (message) => { throw new Error(message); };
const git = (...args) => execFileSync("git",args,{encoding:"utf8",stdio:["ignore","pipe","ignore"]}).trim();
const importFile = (path) => import(pathToFileURL(resolve(path)).href);

export async function checkout() {
  const root=git("rev-parse","--show-toplevel");
  const remotes=["https://github.com/"+repo, "https://github.com/"+repo+".git", "git@github.com:"+repo+".git"];
  if (root !== await realpath(".") || git("status","--porcelain","--untracked-files=no") || !remotes.includes(git("remote","get-url","origin")))
    fail("Run from the clean root of a trusted Tempo checkout.");
  return {root,sha:git("rev-parse","HEAD")};
}

export function checkState(state, origin, now = Date.now()/1000) {
  const host = new URL(origin).hostname;
  if (!Array.isArray(state.cookies) || !state.cookies.length || !Array.isArray(state.origins) ||
      state.origins.some(item => item.origin !== origin) ||
      state.cookies.some(cookie => cookie.domain !== host) ||
      !state.cookies.some(cookie => cookie.secure && cookie.value && (cookie.expires === -1 || cookie.expires > now))) {
    fail("The approved fixture must contain current secure cookies bound to this preview host only.");
  }
}

export async function verifiedOrigin(target, sha) {
  const {findPreview, servedRevisionMatches} = await importFile("scripts/factory/hostinger-pr-preview.mjs");
  let origin;
  if (target === "integration") {
    const branch = await fetch("https://api.github.com/repos/"+repo+"/branches/integration", {redirect:"error",signal:AbortSignal.timeout(15000)});
    if (!branch.ok || (await branch.json()).commit?.sha !== sha) fail("Integration changed or could not be verified.");
    const {origins} = await importFile("scripts/factory/hostinger-release.mjs");
    origin = origins.preview;
  } else {
    if (!/^[1-9]\d*$/.test(target)) fail("Target must be integration or a Tempo PR number.");
    const pr = await fetch("https://api.github.com/repos/"+repo+"/pulls/"+target, {redirect:"error",signal:AbortSignal.timeout(15000)});
    if (!pr.ok) fail("Cannot verify the Tempo PR.");
    const data = await pr.json();
    if (data.head?.repo?.full_name !== repo || data.base?.ref !== "integration") fail("A same-repository PR into integration is required.");
    origin = await findPreview({repo,number:target,head:sha});
  }
  if (!origin || !await servedRevisionMatches(origin,sha)) fail("Hostinger has not served the exact checkout revision.");
  return origin;
}

export async function main([journey, target], env=process.env) {
  if (!Object.hasOwn(journeys,journey) || !target) fail("Expected: node run.mjs notes|onboarding PR_NUMBER|integration");
  const fixture = env.TEMPO_E2E_STORAGE_STATE;
  if (!fixture || !isAbsolute(fixture)) fail("TEMPO_E2E_STORAGE_STATE must identify a private absolute runner path.");
  if (!env.TEMPO_E2E_FIXTURE_UID) fail("TEMPO_E2E_FIXTURE_UID must identify the approved test account.");
  if (env.TEMPO_E2E_AUTH_BYPASS || env.NEXT_PUBLIC_TEMPO_E2E_AUTH_BYPASS) fail("Use a runner without authentication bypass variables.");
  const stat = await lstat(fixture).catch(()=>null);
  if (!stat?.isFile() || !process.getuid || stat.uid !== process.getuid() || (stat.mode & 0o077))
    fail("A runner-owned private fixture file is required on Linux.");
  const {root,sha}=await checkout();
  if ((await realpath(fixture)).startsWith(root+"/")) fail("Mount the fixture outside the repository.");
  const spec = "tests/e2e/screens/"+journeys[journey];
  git("ls-files","--error-unmatch",spec);
  const origin=await verifiedOrigin(target,sha);
  let state;
  try { state=JSON.parse(await readFile(fixture,"utf8")); } catch { fail("The fixture could not be read."); }
  checkState(state,origin);
  const require=createRequire(join(root,"package.json"));
  const {request}=require("@playwright/test");
  const context=await request.newContext({storageState:state,baseURL:origin});
  try {
    const response=await context.post("/api/auth/insforge/refresh",{headers:{"X-Tempo-Session":"1"},maxRedirects:0,timeout:15000});
    if (response.status()!==200 || (await response.json()).user?.id !== env.TEMPO_E2E_FIXTURE_UID)
      fail("The real InsForge session did not match the designated fixture account.");
    state=await context.storageState();
    checkState(state,origin);
  } finally { await context.dispose(); }
  const temp=await mkdtemp(join(tmpdir(),"tempo-preview-run-"));
  const childEnv=Object.fromEntries(Object.entries(env).filter(([key])=>[
    "PATH","HOME","LANG","TMPDIR","XDG_CONFIG_HOME","XDG_CACHE_HOME","PLAYWRIGHT_BROWSERS_PATH",
  ].includes(key)));
  Object.assign(childEnv,{CI:"1",PLAYWRIGHT_BASE_URL:origin,NEXT_PUBLIC_DATA_BACKEND:"insforge",
    TEMPO_JOURNEY_SPEC:journeys[journey],TEMPO_TEST_OUTPUT:temp,
    PW_TEST_NO_ERROR_CONTEXT:"1"});
  const cli=require.resolve("@playwright/test/cli");
  const config=fileURLToPath(new URL("./playwright.config.cjs",import.meta.url));
  const bridge=fileURLToPath(new URL("./state-bridge.py",import.meta.url));
  const run=spawnSync("python3",[bridge,process.execPath,cli,"test","--config",config],{
    cwd:root,env:childEnv,input:JSON.stringify(state),stdio:["pipe","ignore","ignore"],timeout:255000,
  });
  if (await verifiedOrigin(target,sha)!==origin) fail("Preview origin changed during the run.");
  if (run.status!==0) fail("The signed-in journey failed, was skipped, or timed out. Raw session-bearing output was suppressed.");
  console.log(JSON.stringify({journey,origin,revision:sha,passed:2,skipped:0}));
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url)
  main(process.argv.slice(2)).catch(error=>{
    // Only our fixed messages are printable. Dependency errors may carry request data.
    console.error(error.constructor === Error && error.stack?.split("\n")[1]?.includes("at fail ") ? error.message : "Preview preflight or journey failed.");
    process.exitCode=1;
  });
