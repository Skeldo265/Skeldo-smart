// On-device learning: a logistic regression trained (gradient descent) on the user's own
// edits: which study slots they keep / add (label 1) vs delete / move away from (label 0).
export const MIN_SAMPLES = 20;

export function features(day, start, end, wake, sleep) {
  const f = new Array(34).fill(0);
  f[Math.min(Math.floor(start / 60), 23)] = 1;
  f[24 + (day % 7)] = 1;
  f[31] = (start - wake) / 60 / 6;
  f[32] = (sleep - end) / 60 / 6;
  f[33] = (end - start) / 60 / 3;
  return f;
}
const sigmoid = (z) => 1 / (1 + Math.exp(-z));
const dot = (w, x, b) => x.reduce((s, v, i) => s + v * w[i], b);

export function trainModel(samples, epochs = 300, lr = 0.3, l2 = 0.01) {
  if (!samples || samples.length < MIN_SAMPLES) return null;
  const pos = samples.filter((s) => s.label === 1).length, neg = samples.length - pos;
  if (!pos || !neg) return null;
  const X = samples.map((s) => features(s.day, s.start, s.end, s.wake, s.sleep));
  const wp = samples.length / (2 * pos), wn = samples.length / (2 * neg); // class balance
  const w = new Array(34).fill(0);
  let b = 0;
  for (let ep = 0; ep < epochs; ep++) {
    const gw = new Array(34).fill(0);
    let gb = 0;
    samples.forEach((s, i) => {
      const err = (sigmoid(dot(w, X[i], b)) - s.label) * (s.label ? wp : wn);
      for (let j = 0; j < 34; j++) gw[j] += err * X[i][j];
      gb += err;
    });
    for (let j = 0; j < 34; j++) w[j] -= lr * (gw[j] / samples.length + l2 * w[j]);
    b -= lr * gb / samples.length;
  }
  return { w, b, n: samples.length };
}

// Returns a scorer(day,start,end,wake,sleep) -> probability the user likes this slot.
export const modelScorer = (m) => m && ((d, s, e, wake, sleep) => sigmoid(dot(m.w, features(d, s, e, wake, sleep), m.b)));
export const modelWeight = (m) => Math.min(0.8, m.n / 150);
