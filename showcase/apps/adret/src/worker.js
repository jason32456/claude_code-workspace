import { yearHours } from './shadow.js';

self.onmessage = (e) => {
  const { id, scene } = e.data;
  const t0 = performance.now();
  const months = yearHours(scene);
  self.postMessage({ id, months, ms: performance.now() - t0 }, months.map((m) => m.buffer));
};
