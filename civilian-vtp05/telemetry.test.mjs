import test from 'node:test';
import assert from 'node:assert/strict';
import {createRecorder} from './telemetry.mjs';
const body = () => ({r:[1,2,3], v:[3,4,0], q:[0,0,0,1], w:[0,0,0]});
test('read-only SI telemetry and local height', () => {
  const rec = createRecorder(2), s = body(), f = rec.record(0,s);
  assert.equal(f.speed,5); assert.equal(f.height,3);
  s.r[2] = 99; assert.equal(f.r[2],3);
  assert.throws(() => { f.r[2] = 10; }, TypeError);
  rec.frames().pop(); assert.equal(rec.frames().length,1);
});
test('bounded chronological replay and reset', () => {
  const rec = createRecorder(2);
  for (const t of [0,1,2]) rec.record(t,body());
  assert.deepEqual(rec.frames().map(f=>f.t),[1,2]);
  assert.throws(()=>rec.record(2,body()),RangeError);
  rec.clear(); rec.record(0,body()); assert.equal(rec.frames().length,1);
});
test('reject invalid samples and capacity', () => {
  assert.throws(()=>createRecorder(0),RangeError);
  const rec = createRecorder();
  assert.throws(()=>rec.record(NaN,body()),RangeError);
  assert.throws(()=>rec.record(0,{...body(),q:[0,0,0,0]}),RangeError);
  assert.throws(()=>rec.record(0,{...body(),v:[NaN,0,0]}),RangeError);
  assert.equal(rec.frames().length,0);
});
