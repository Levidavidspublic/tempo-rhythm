import assert from 'node:assert/strict';
import test from 'node:test';
import {frontMatter, inFolders} from './scope-guard.mjs';

for (const [name, newline] of [['LF', '\n'], ['CRLF', '\r\n']]) {
  test(`ticket scope uses the same exact paths with ${name}`, () => {
    const body = [
      '<!-- generated ticket -->', '---', 'type: component', 'scope:',
      '  - apps/web/plan.ts', '  - packages/ui/', '---', 'Ticket details',
    ].join(newline);
    const ticket = frontMatter(body);
    assert.deepEqual(ticket, {
      type: 'component',
      scope: ['apps/web/plan.ts', 'packages/ui/'],
    });
    assert.equal(inFolders('apps/web/plan.ts', ticket.scope), true);
    assert.equal(inFolders('packages/ui/today.ts', ticket.scope), true);
    assert.equal(inFolders('apps/web/planner.ts', ticket.scope), false);
    assert.equal(inFolders('packages/ui-other/a.ts', ticket.scope), false);
    assert.equal(frontMatter('type: component' + newline), null);
  });
}
