import assert from 'node:assert/strict';
import test from 'node:test';
import { firstBatchSize } from '../src/lib/useSeriesDisclosure.ts';

test('the first batch of an opened series covers the screen', () => {
  // 1200 / 200 = 6 columns, 900 / 300 = 3 rows and one more below the fold.
  assert.equal(firstBatchSize({ width: 200, height: 300 }, 1200, 900), 24);
  assert.ok(firstBatchSize({ width: 110, height: 230 }, 1900, 1000) >= 90);
});

test('an unmeasured or oversized card still yields a usable batch', () => {
  assert.equal(firstBatchSize({ width: 0, height: 0 }, 1200, 900), 24);
  assert.equal(firstBatchSize({ width: 2000, height: 3000 }, 1200, 900), 12);
});
