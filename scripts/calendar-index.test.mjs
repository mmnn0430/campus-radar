import test from 'node:test';
import assert from 'node:assert/strict';
import { indexPredictionsByDay } from '../lib/calendar-index.ts';
test('calendar index preserves order and source objects across year boundaries', () => {
  const items = Object.freeze([
    Object.freeze({ predicted: '2026-12-31', id: 1 }),
    Object.freeze({ predicted: '2027-01-01', id: 2 }),
    Object.freeze({ predicted: '2026-12-31', id: 3 }),
  ]);
  const days = indexPredictionsByDay(items);
  for (const date of ['2026-12-31', '2027-01-01'])
    assert.deepEqual(
      days.get(date),
      items.filter((item) => item.predicted === date),
    );
  assert.equal(days.get('2026-12-31')[0], items[0]);
  assert.equal(days.get('2027-02-01'), undefined);
});
test('clearing or changing school data does not retain calendar entries', () => {
  indexPredictionsByDay([{ predicted: '2026-12-31' }]);
  assert.equal(indexPredictionsByDay([]).size, 0);
  assert.equal(
    indexPredictionsByDay([{ predicted: '2027-01-01' }]).has('2026-12-31'),
    false,
  );
});
