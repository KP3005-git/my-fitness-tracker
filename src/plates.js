export const plateSizes = [45, 35, 25, 10, 5, 2.5];

export function platePlan(target, bar) {
  if (![target, bar].every(value => Number.isFinite(value) && value > 0 && value <= Number.MAX_SAFE_INTEGER / 100))
    return { error: 'Enter a positive target and bar weight.' };
  if (target < bar) return { error: 'The target is lighter than the empty bar.' };

  // Round away floating-point noise before counting matched pairs of 2.5 lb plates.
  const steps = Number(((target - bar) / 5).toFixed(10));
  const lower = Math.floor(steps);
  let remaining = lower * 2.5;
  const plates = [];
  for (const size of plateSizes) {
    const count = Math.floor(remaining / size);
    if (count) plates.push({ size, count });
    remaining -= count * size;
  }
  return { plates, total: bar + lower * 5, next: lower === steps ? null : bar + (lower + 1) * 5 };
}
