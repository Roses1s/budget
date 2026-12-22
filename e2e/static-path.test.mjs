import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { isInsideDirectory } from './static-path.mjs';

test('static proxy path boundary rejects sibling directories with a shared prefix', () => {
  const distRoot = path.resolve('/tmp/budget/apps/web/dist');

  assert.equal(isInsideDirectory(distRoot, path.join(distRoot, 'assets', 'app.js')), true);
  assert.equal(isInsideDirectory(distRoot, distRoot), true);
  assert.equal(
    isInsideDirectory(distRoot, path.resolve('/tmp/budget/apps/web/dist-private/secret.txt')),
    false,
  );
  assert.equal(
    isInsideDirectory(distRoot, path.resolve(distRoot, '..', 'dist-private', 'secret.txt')),
    false,
  );
});
