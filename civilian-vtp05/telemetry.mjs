// Read-only educational telemetry for a generic inert body in local ENU, SI.
// No aircraft models, controls, targets, prediction or mission inputs.
export function createRecorder(capacity = 600) {
  if (!Number.isSafeInteger(capacity) || capacity < 1) throw new RangeError('invalid capacity');
  const frames = [];
  const vector = (v, n) => {
    if (!v || v.length !== n || !Array.from(v).every(Number.isFinite)) throw new RangeError('invalid vector');
    return Object.freeze(Array.from(v));
  };
  return Object.freeze({
    record(t, s) {
      if (!Number.isFinite(t) || t < 0 || (frames.length && t <= frames.at(-1).t)) throw new RangeError('non-increasing time');
      const r = vector(s.r, 3), v = vector(s.v, 3), q = vector(s.q, 4), w = vector(s.w, 3);
      if (Math.abs(Math.hypot(...q) - 1) > 1e-8) throw new RangeError('invalid quaternion');
      const speed = Math.hypot(...v);
      if (!Number.isFinite(speed)) throw new RangeError('derived speed overflow');
      const frame = Object.freeze({t, r, v, q, w, speed, height: r[2]});
      frames.push(frame);
      // shortcut: bounded array shift, replace with ring buffer if profiling requires it.
      if (frames.length > capacity) frames.shift();
      return frame;
    },
    frames: () => frames.slice(),
    clear: () => { frames.length = 0; }
  });
}
