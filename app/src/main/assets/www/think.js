// Asks the background thread to study a cover. If this phone can't start one, does it here instead.
let worker = null, broken = false, next = 0;
const waiting = new Map();

function start() {
  worker = new Worker('./brain.js', { type: 'module' });
  worker.onmessage = ({ data }) => { const w = waiting.get(data.id); waiting.delete(data.id); clearTimeout(w?.timer); data.error ? w?.no(new Error(data.error)) : w?.ok(data.r); };
  worker.onerror = () => giveUp();
}
function giveUp() {
  broken = true; worker?.terminate(); worker = null;
  for (const [id, w] of waiting) { waiting.delete(id); clearTimeout(w.timer); here(w.args).then(w.ok, w.no); }
}
const here = async args => (await import('./understand.js')).understand(...args);

export function think(...args) {
  if (broken) return here(args);
  return new Promise((ok, no) => {
    const id = next++;
    waiting.set(id, { ok, no, args, timer: setTimeout(giveUp, 30000) });
    try { if (!worker) start(); worker.postMessage({ id, args }); } catch { giveUp(); }
  });
}
