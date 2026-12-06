#!/usr/bin/env node
// Run from a trusted ticket checkout. Requires Node 22+, Git 2.38+ and authenticated gh.
import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import path from 'node:path';

const help = [
  'Usage: node /path/to/agent-clean-push.mjs [--checks]',
  'Run inside a trusted Tempo Flow checkout on t/<issue>-<slug>.',
  'Default: verify the committed delta, live open ticket scope, and integration mergeability.',
  '--checks: also run pinned local lint, typecheck, tests, build, and Tempo policy scans.',
  'Prepare dependencies with the repository frozen lockfile before running --checks.',
  'Match the CI Node major for local checks: 24.',
  'The tool fetches remote-tracking refs. It does not push, merge, install, or open a PR.',
  'Package scripts execute your checkout. Use a trusted isolated workspace without credentials.',
  'Ticket DONE, standalone Playwright E2E, preview, review and GitHub gates require separate evidence.',
  'Exit 0 = requested checks passed; exit 1 = blocked; exit 2 = invalid arguments.'
].join('\n');

const args = process.argv.slice(2);
if (args.length === 1 && args[0] === '--help') {
  console.log(help);
  process.exit(0);
}
if (args.length > 1 || (args.length && args[0] !== '--checks')) {
  console.error(help);
  process.exit(2);
}

let cwd = process.cwd();
class PreflightError extends Error {}
const env = { ...process.env, GIT_TERMINAL_PROMPT: '0', GH_PROMPT_DISABLED: '1', COREPACK_ENABLE_NETWORK: '0' };

function command(program, argv, description, { quiet = false, accept = [0], environment = env } = {}) {
  const result = spawnSync(program, argv, {
    cwd, env: environment, windowsHide: true, encoding: 'utf8',
    stdio: quiet ? 'ignore' : ['ignore', 'pipe', 'ignore'], maxBuffer: 20 * 1024 * 1024
  });
  if (result.error || !accept.includes(result.status)) {
    const reason = result.error?.code || result.signal || ('exit ' + result.status);
    throw new PreflightError(description + ' (' + reason + ').');
  }
  return { output: result.stdout || '', status: result.status };
}

function git(args, description) {
  return command('git', args, description).output;
}

function assertClean() {
  const status = git(['status', '--porcelain=v1', '-z', '--untracked-files=all'], 'Cannot read worktree status');
  if (status) {
    const knownDeclarations = ['apps/web/next-env.d.ts', 'apps/landing/next-env.d.ts'];
    const declarations = knownDeclarations.filter(p => status.split('\0').some(entry => entry.slice(3) === p));
    const detail = declarations.length ? ' Tracked Next declarations changed: ' + declarations.join(', ') + '.' : '';
    throw new PreflightError('Worktree has staged, unstaged or untracked changes. Inspect git status before publishing.' + detail);
  }
}

function originRepo(url) {
  const match = /^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)Levidavidspublic\/(tempo-rhythm)(?:\.git)?\/?$/i.exec(url.trim());
  if (!match) throw new PreflightError('Origin must identify the supported GitHub repository without embedded credentials.');
  return match[1].toLowerCase();
}

function changedFiles(base, head) {
  const fields = git(['diff', '--name-status', '-z', '--find-renames', base, head, '--'], 'Cannot read ticket delta').split('\0');
  fields.pop();
  const files = [];
  for (let i = 0; i < fields.length;) {
    const status = fields[i++];
    const first = fields[i++];
    if (/^[RC]/.test(status)) {
      files.push({ status, previous_filename: first, filename: fields[i++] });
    } else {
      files.push({ status, filename: first });
    }
  }
  return files;
}

function blob(ref, name) {
  return git(['show', ref + ':' + name], 'Cannot read required file from Git');
}

// Load the pure guard functions from the freshly fetched integration commit in memory.
// An ordinary ticket must never be able to replace the guard that checks its own diff.
async function basePolicy(base) {
  const asModule = (s) => 'data:text/javascript;base64,' + Buffer.from(s).toString('base64');
  const helper = asModule(blob(base, 'scripts/factory/gh-api.mjs'));
  const load = (name) => import(asModule(blob(base, 'scripts/factory/' + name)
    .replace(/from (["'])\.\/gh-api\.mjs\1/g, 'from ' + JSON.stringify(helper))));
  const [scope, config] = await Promise.all([load('scope-guard.mjs'), load('config-guard.mjs')]);
  const rules = JSON.parse(blob(base, 'scripts/factory/scope-guard.config.json'));
  return { scope, config, rules };
}

function guardedPackages(files, base, head, keys) {
  const pkg = /(^|\/)package\.json$/;
  const guarded = [];
  for (const f of files) {
    if (!pkg.test(f.filename) && !pkg.test(f.previous_filename || '')) continue;
    if (!['M', 'A'].includes(f.status)) { guarded.push(f.filename); continue; }
    const before = f.status === 'A' ? {} : JSON.parse(blob(base, f.filename));
    const after = JSON.parse(blob(head, f.filename));
    if (keys.some(k => JSON.stringify(before[k] ?? null) !== JSON.stringify(after[k] ?? null))) {
      guarded.push(f.filename);
    }
  }
  return guarded;
}

function verifyTicket(branch, base, mergeBase, head, issue, files, policy) {
  const fm = policy.scope.frontMatter(issue.body);
  if (!fm || !['component', 'data'].includes(fm.type)) throw new PreflightError('Ticket needs valid type and scope front matter.');
  const scopePaths = Array.isArray(fm.scope) ? fm.scope : [fm.scope];
  if (!scopePaths.length || scopePaths.some(p => typeof p !== 'string' || !p.trim())) {
    throw new PreflightError('Ticket front matter has no usable scope.');
  }
  const allPaths = files.flatMap(f => [f.filename, f.previous_filename].filter(Boolean));
  const outside = allPaths.filter(p => !policy.scope.inFolders(p, scopePaths));
  if (outside.length) throw new PreflightError(outside.length + ' changed path(s) outside the ticket scope (rename sources included).');
  if (allPaths.some(p => p.startsWith('convex/'))) {
    throw new PreflightError('The legacy backend is frozen for ordinary tickets.');
  }
  const pr = { base: { ref: 'integration', sha: base }, head: { ref: branch, sha: head },
    labels: [], body: 'Closes #' + issue.number, user: {} };
  const extraGuarded = guardedPackages(files, mergeBase, head, policy.config.PKG_KEYS);
  const configResult = policy.config.judge({ pr, files, extraGuarded });
  if (configResult.problems.length) throw new PreflightError('Config guard requires a separate authorized config or ticket-definition PR.');
  const result = policy.scope.judge({ pr, labels: [], ticket: issue.number, fm, files, commitFiles: [], config: policy.rules });
  if (result.problems.length) throw new PreflightError('Repository scope guard rejected the ordinary ticket delta. Review shared hot files and data-folder rules.');
}

function fetchBranch(branch) {
  const ref = 'refs/heads/' + branch;
  const target = 'refs/remotes/origin/' + branch;
  git(['fetch', '--no-tags', '--no-write-fetch-head', 'origin', '+' + ref + ':' + target], 'Cannot fetch ' + branch);
  return git(['rev-parse', '--verify', target + '^{commit}'], 'Cannot resolve fetched commit').trim();
}

function verifyRemoteTicket(branch, head) {
  const available = git(['ls-remote', '--heads', 'origin', 'refs/heads/' + branch], 'Cannot inspect remote ticket branch').trim();
  if (!available) return;
  const remoteHead = fetchBranch(branch);
  const ancestry = command('git', ['merge-base', '--is-ancestor', remoteHead, head], 'Cannot check push ancestry', { accept: [0, 1] });
  if (ancestry.status !== 0) throw new PreflightError('Remote ticket branch is ahead or diverged. A normal push would be rejected.');
}

function runChecks(base, head) {
  if (process.versions.node.split('.')[0] !== '24') {
    throw new PreflightError('Run --checks with the CI Node major, 24.');
  }
  const manifest = JSON.parse(blob(head, 'package.json'));
  const pin = JSON.parse(blob(base, 'package.json')).packageManager;
  const manager = 'bun';
  const match = /^(bun|pnpm)@(\d+\.\d+\.\d+)(?:\+sha\d+\.[a-f0-9]+)?$/.exec(pin || '');
  if (!match || match[1] !== manager || manifest.packageManager !== pin) throw new PreflightError('Package manager pin is missing or differs from integration.');
  let program = manager;
  let prefix = [];
  if (process.platform === 'win32') {
    const candidates = command('where.exe', [manager], 'Cannot locate ' + manager).output.trim().split(/\r?\n/);
    const launcher = candidates.find(p => /\.(exe|cmd)$/i.test(p));
    if (launcher && /\.exe$/i.test(launcher)) program = realpathSync(launcher);
    else if (launcher) {
      // Only constant program/script names constructed below are ever passed to cmd.exe.
      program = process.env.ComSpec || 'cmd.exe';
      prefix = ['/d', '/s', '/c', manager + '.cmd'];
    } else throw new PreflightError('No supported Windows launcher for ' + manager + '.');
  }
  const version = command(program, [...prefix, '--version'], 'Cannot read installed ' + manager + ' version').output.trim();
  if (version !== match[2]) throw new PreflightError('Install the pinned ' + manager + '@' + match[2] + ' before running --checks.');
  const scripts = ['lint', 'typecheck', 'test', 'build'];
  scripts.push('check:notices', 'scan:forbidden-tech', 'scan:ram-only-audit', 'scan:design-tokens');
  for (const script of scripts) {
    if (!Object.hasOwn(manifest.scripts ?? {}, script)) throw new PreflightError('Missing required script: ' + script);
    console.log('Running ' + manager + ' run ' + script);
    const environment = script === 'build' ? { ...env, NEXT_PUBLIC_CONVEX_URL: 'https://example.convex.cloud' } : env;
    command(program, [...prefix, 'run', script], manager + ' run ' + script + ' failed; run it locally to inspect its output', { quiet: true, environment });
    console.log('PASS ' + script);
  }
}

async function main() {
  cwd = path.resolve(git(['rev-parse', '--show-toplevel'], 'Run this command inside a Git checkout').trim());
  const repo = originRepo(git(['remote', 'get-url', 'origin'], 'Cannot read origin'));
  const pushUrls = git(['remote', 'get-url', '--push', '--all', 'origin'], 'Cannot read origin push destination').trim().split(/\r?\n/);
  if (pushUrls.length !== 1 || originRepo(pushUrls[0]) !== repo) throw new PreflightError('Origin has an unexpected push destination.');
  const branch = git(['branch', '--show-current'], 'Cannot determine current branch').trim();
  const ticket = /^t\/([1-9]\d*)-[a-z0-9][a-z0-9-]*$/.exec(branch);
  if (!ticket) throw new PreflightError('Use an ordinary t/<issue>-<short-slug> branch. Protected, batch, config and detached heads use their own workflows.');
  assertClean();
  const head = git(['rev-parse', 'HEAD'], 'Cannot read HEAD').trim();
  const base = fetchBranch('integration');
  const mergeBase = git(['merge-base', base, head], 'No merge base available; deepen a shallow clone or check branch history').trim();
  const files = changedFiles(mergeBase, head);
  if (!files.length) throw new PreflightError('No committed file delta against integration.');
  verifyRemoteTicket(branch, head);
  if (base !== mergeBase) {
    const merge = command('git', ['merge-tree', '--write-tree', base, head], 'Cannot compute a trial merge (Git 2.38+ required)', { accept: [0, 1], quiet: true });
    if (merge.status) throw new PreflightError('The ticket conflicts with current integration. Resolve the conflict on the ticket branch.');
  }
  const issue = JSON.parse(command('gh', ['api', '--hostname', 'github.com', 'repos/Levidavidspublic/' + repo + '/issues/' + ticket[1]], 'Cannot read ticket on GitHub').output);
  if (issue.pull_request || issue.state !== 'open' || String(issue.number) !== ticket[1]) throw new PreflightError('The branch number must identify an open issue in this repo.');
  verifyTicket(branch, base, mergeBase, head, issue, files, await basePolicy(base));
  if (args.includes('--checks')) {
    console.log('Scope verified. Checking local toolchain and quality scripts.');
    runChecks(base, head);
  }
  if (git(['rev-parse', 'HEAD'], 'Cannot recheck HEAD').trim() !== head ||
      git(['branch', '--show-current'], 'Cannot recheck branch').trim() !== branch) throw new PreflightError('Checkout changed during quality checks.');
  if (args.includes('--checks')) console.log('All package checks passed for commit ' + head + '. Verifying clean worktree.');
  assertClean();
  console.log('SCOPE PASS | ' + repo + ' #' + issue.number + ' | ' + files.length + ' file(s) | head ' + head + ' | integration ' + base);
  console.log(args.includes('--checks') ? 'LOCAL CHECKS PASS | ticket DONE, standalone E2E, preview and remote gates still require evidence.' :
    'Scope only. Local quality checks were not run.');
}

main().catch(error => {
  // Unexpected library/JSON errors could contain source data. Emit only messages we construct.
  const message = error instanceof PreflightError ? error.message : 'Could not evaluate repository policy or metadata.';
  console.error('BLOCKED: ' + message);
  process.exitCode = 1;
});
