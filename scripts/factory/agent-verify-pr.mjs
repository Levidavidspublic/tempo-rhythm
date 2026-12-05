#!/usr/bin/env node
// Read-only receipt for a ticket PR into integration. Uses the signed-in gh CLI.
import { spawnSync } from 'node:child_process';

const usage = 'node agent-verify-pr.mjs <PR number> <expected 40-character head SHA>';
const [number, expected, ...extra] = process.argv.slice(2);
if (number === '--help') {
  console.log(usage);
  process.exit(0);
}
if (!/^[1-9]\d*$/.test(number) ||
    !/^[0-9a-f]{40}$/i.test(expected) || extra.length) {
  console.error(usage);
  process.exit(2);
}

const fullName = 'Levidavidspublic/tempo-rhythm';
function gh(args, statuses = [0]) {
  const result = spawnSync('gh', args, { encoding: 'utf8', windowsHide: true, timeout: 45000 });
  if (!statuses.includes(result.status)) {
    throw new Error('Could not read GitHub evidence. Check gh access and retry.');
  }
  return JSON.parse(result.stdout);
}

function readPr() {
  return gh(['pr', 'view', number, '-R', fullName, '--json',
    'baseRefName,baseRefOid,headRefOid,isDraft,state,mergeStateStatus,mergeable,reviewDecision']);
}

function verify() {
  const pr = readPr();
  if (pr.state !== 'OPEN' || pr.baseRefName !== 'integration' || pr.headRefOid !== expected.toLowerCase()) {
    throw new Error('Expected an open PR into integration at ' + expected + '. Actual: ' +
      [pr.state, pr.baseRefName, pr.headRefOid].join(' '));
  }
  const rules = gh(['api', 'repos/' + fullName + '/rules/branches/integration']);
  const required = new Set(rules.filter(rule => rule.type === 'required_status_checks')
    .flatMap(rule => rule.parameters.required_status_checks.map(check => check.context)));
  if (!required.size) throw new Error('GitHub returned no required contexts for integration.');
  // gh asks GitHub which check runs are required on this PR, including its test merge.
  const checks = gh(['pr', 'checks', number, '-R', fullName, '--required', '--json',
    'name,state,bucket,link'], [0, 1, 8]);
  const tip = gh(['api', 'repos/' + fullName + '/git/ref/heads/integration']).object.sha;
  const after = readPr();
  if (pr.headRefOid !== after.headRefOid || pr.baseRefOid !== after.baseRefOid ||
      after.baseRefName !== pr.baseRefName || after.state !== pr.state) {
    throw new Error('The PR changed while reading the checks. Retry against its current head.');
  }
  console.log(fullName + ' #' + number + '  head ' + after.headRefOid + '  base ' + after.baseRefOid);
  if (tip !== after.baseRefOid) {
    console.log('Current integration is ' + tip + '. These results do not prove a test against that tip.');
  }
  let complete = true;
  for (const name of new Set([...required, ...checks.map(check => check.name)])) {
    const matches = checks.filter(check => check.name === name);
    if (!matches.length) {
      console.log(name + '  MISSING');
      complete = false;
    }
    for (const check of matches) {
      console.log([name, check.state, check.link].join('  '));
      if (check.bucket !== 'pass' || check.state !== 'SUCCESS') complete = false;
    }
  }
  console.log('Draft: %s | merge state: %s | conflicts: %s | review: %s', after.isDraft,
    after.mergeStateStatus, after.mergeable, after.reviewDecision || 'unspecified');
  console.log(complete ? 'Required checks passed on this PR snapshot.' : 'Required checks incomplete or unsuccessful.');
  if (!complete || tip !== after.baseRefOid || after.isDraft || after.mergeable !== 'MERGEABLE' || after.mergeStateStatus !== 'CLEAN' ||
      after.reviewDecision === 'CHANGES_REQUESTED' || after.reviewDecision === 'REVIEW_REQUIRED') {
    console.log('PR still has a failing, unverified or pending merge condition.');
    process.exitCode = 1;
  }
}

try {
  verify();
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
