import test from 'node:test';
import assert from 'node:assert/strict';
import {createAdExperiment} from '../../soepgames/games/aces-assets/assets/ad-experiment.mjs';
import {createMockAdCounter} from '../../soepgames/games/aces-assets/assets/mock-ad-counter.mjs';

function clockFixture() {
  let now = 0, serial = 0;
  const jobs = new Map();
  const clock = {
    now: () => now,
    setTimeout: (fn, ms) => { const id = ++serial; jobs.set(id, { fn, at: now + ms }); return id; },
    clearTimeout: id => jobs.delete(id),
  };
  function advance(ms) {
    const end = now + ms;
    while (true) {
      const next = [...jobs].sort((a, b) => a[1].at - b[1].at)[0];
      if (!next || next[1].at > end) break;
      now = next[1].at; jobs.delete(next[0]); next[1].fn();
    }
    now = end;
  }
  return { clock, advance };
}

test('Firestore counter sends one +1 only on closed-to-running; repeated click and completion do not add', () => {
  const writes = [];
  const onStart = createMockAdCounter({
    firestore: { name: 'test-db' },
    doc: (db, ...path) => ({ db, path }),
    increment: amount => ({ kind: 'increment', amount }),
    updateDoc: (ref, value) => { writes.push({ ref, value }); return new Promise(() => {}); },
  });
  const { clock, advance } = clockFixture();
  let paid = 0;
  const controller = createAdExperiment({ clock, storage: null, visibility: null, eventTarget: null, onStart, onReward: () => { paid++; return true; } });

  assert.equal(writes.length, 0, 'construction/render must not count');
  controller.click();
  controller.click();
  assert.equal(controller.getState().status, 'running');
  assert.equal(writes.length, 1, 'only the first explicit start is counted');
  assert.deepEqual(writes[0].ref.path, ['private_metrics', 'aces_mock_ad']);
  assert.deepEqual(writes[0].value, { clicks: { kind: 'increment', amount: 1 } });

  advance(10000);
  assert.equal(controller.getState().status, 'completed');
  assert.equal(paid, 1);
  assert.equal(writes.length, 1, 'timer/reward does not create another count');
  controller.destroy();
});

test('rejected asynchronous counter does not block game timer or reward', async () => {
  const { clock, advance } = clockFixture();
  let paid = 0, attempts = 0;
  const onStart = createMockAdCounter({
    firestore: {},
    doc: () => 'private_metrics/aces_mock_ad',
    increment: amount => amount,
    updateDoc: () => { attempts++; return Promise.reject(new Error('offline')); },
  });
  const controller = createAdExperiment({ clock, storage: null, visibility: null, eventTarget: null, onStart, onReward: () => { paid++; return true; } });
  controller.click();
  assert.equal(controller.getState().status, 'running');
  advance(10000);
  await Promise.resolve();
  assert.equal(attempts, 1);
  assert.equal(controller.getState().status, 'completed');
  assert.equal(paid, 1);
  controller.destroy();
});
