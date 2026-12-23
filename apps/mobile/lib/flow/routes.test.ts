import { expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const app = resolve(import.meta.dir, '../..');
const contract = readFileSync(
  resolve(app, '../../docs/contract/CONTRACT.md'),
  'utf8'
);
const table = contract.split('## Screens')[1].split('### Existing entry')[0];
const routes = table
  .split('\n')
  .filter((line) => /^\| [a-z]/.test(line))
  .map((line) => {
    const [, key, , mobile] = line.split('|').map((x) => x.trim());
    const name = mobile.split(' ')[0].replace(/^\+?\/?/, '');
    const file = resolve(
      app,
      'app',
      name.startsWith('(auth)') ? name : '(tempo)/' + name
    );
    return { key, file };
  });
test('every contract screen has a mobile route or parent, including native overrides', () => {
  expect(routes.map((r) => r.key)).toEqual(
    'signIn signUp verify waiting onboarding today dump proposal daily weekly plan calendar event tasks task priority energy checklists projects project board notes page newPage journal templates builder sketch editor run habits habit routines routine goals goal progress tracking focus movement breathwork insights activity coach history voice memory importMemory nags modules preview marketplace plugin study search command empty notifications alerts settings profile preferences accessibility integrations privacy founder billing trial approvals'.split(
      ' '
    )
  );
  for (const { key, file } of routes) {
    const path = existsSync(file + '.tsx') ? file : file + '/index';
    expect(existsSync(path + '.tsx'), key).toBe(true);
    for (const platform of ['web', 'native']) {
      const entry = existsSync(path + '.' + platform + '.tsx')
        ? path + '.' + platform + '.tsx'
        : path + '.tsx';
      const source = readFileSync(entry, 'utf8');
      expect(source, key).toContain('export default function');
      expect(source, key).toContain('@/components/flow/');
      expect(source, key).not.toMatch(/convex\/react|\.database\.|apps\/web/);
    }
  }
});
test('Expo configuration keeps its identifiers, one owner and an English left-to-right app', () => {
  const { expo } = JSON.parse(readFileSync(resolve(app, 'app.json'), 'utf8'));
  expect(expo.owner).toBe('amitlevin');
  expect(expo.slug).toBe('tempi');
  expect(expo.extra.eas.projectId).toBe(
    '5735bf18-c02e-47f9-9825-57a632c9b72f'
  );
  expect(expo.updates?.url).toBeUndefined();
  expect(expo.ios.bundleIdentifier).toBe('com.temporhythm.app');
  expect(expo.android.package).toBe('com.temporhythm.app');
  expect(expo.plugins).toContainEqual([
    'expo-localization',
    { supportsRTL: false, forcesRTL: false },
  ]);
});
test('ordinary mobile views do not depend on hosted providers or device data stores', () => {
  for (const file of [
    'Planner',
    'Calendar',
    'Pages',
    'Life',
    'Timer',
    'Coach',
    'Explore',
  ]) {
    const source = readFileSync(
      resolve(app, 'components/flow/' + file + '.tsx'),
      'utf8'
    );
    expect(source, file).not.toMatch(
      /fetch\(|AsyncStorage|SecureStore|requestPermissions|\.database\.|from ['"]convex\//
    );
  }
});
