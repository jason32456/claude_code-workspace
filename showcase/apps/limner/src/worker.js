import { run } from './pipeline.js';

self.onmessage = (e) => {
  const { id, rgba, w, h, opts } = e.data;
  try {
    const t0 = performance.now();
    const res = run(rgba, w, h, opts, (stage, p) => self.postMessage({ id, type: 'progress', stage, p }));
    res.ms = performance.now() - t0;
    self.postMessage({ id, type: 'done', res }, [res.fid.buffer, res.hi.buffer]);
  } catch (err) {
    self.postMessage({ id, type: 'error', message: String(err && err.message || err) });
  }
};
