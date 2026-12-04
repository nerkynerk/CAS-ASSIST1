// Read-only regression probe for the Gate A queue defect (a "most likely"
// value outside [min, max]). Run `npm run build` first; no DB/config access.
import { triangular } from '../dist/services/queue-model.js';

const samples = [
  [0.1, 0.1, 0.2, 0.15, 0.12],
  [5.2, 5.2, 5.3, 5.25, 5.21],
  [10.4, 10.45, 20, 33.3, 47.9],
  [47.2, 190.5, 1440.8, 2875.1, 4320.6],
];
let failures = 0;

for (const sample of samples) {
  const result = triangular(sample);
  const modeWithinBounds = result !== null && result.minimum <= result.mode && result.mode <= result.maximum;
  const meanWithinBounds = result !== null && result.minimum <= result.expected && result.expected <= result.maximum;
  const passed = modeWithinBounds && meanWithinBounds;
  if (!passed) failures += 1;
  console.log(JSON.stringify({ status: passed ? 'PASS' : 'FAIL', sample, result, modeWithinBounds, meanWithinBounds }));
}

console.log(JSON.stringify({ passed: samples.length - failures, failed: failures, scope: 'Built queue model (the only implementation).' }));
if (failures) process.exitCode = 1;
