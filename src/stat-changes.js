export const statChangesKey = 'tracker.stat-changes.v1';

function decimalPlaces(value) {
  const [mantissa, exponent = 0] = String(value).split('e');
  const fraction = mantissa.split('.')[1]?.length ?? 0;
  return Math.max(0, fraction - Number(exponent));
}

export function createStatChanges() {
  let snapshot = {};
  let lastStored;

  return function startDisplay() {
    try {
      const raw = globalThis.localStorage.getItem(statChangesKey);
      if (raw !== lastStored) {
        lastStored = raw;
        const saved = JSON.parse(raw);
        snapshot = saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
      }
    } catch { /* Keep tracking in memory when storage is unavailable. */ }
    const displayed = {};
    return {
      indicator(key, value) {
        if (!Number.isFinite(value)) return '';
        const previous = snapshot[key];
        let delta = 0;
        if (Number.isFinite(previous?.value)) {
          if (value === previous.value) delta = previous.delta;
          else {
            const precision = Math.max(decimalPlaces(value), decimalPlaces(previous.value));
            const difference = value - previous.value;
            delta = precision > 100 ? difference : Number(difference.toFixed(precision));
          }
        }
        if (!Number.isFinite(delta)) delta = 0;
        displayed[key] = {value, delta};
        if (!delta) return '';
        const up = delta > 0;
        const amount = Math.abs(delta);
        return ` <span class="stat-change ${up ? 'stat-up' : 'stat-down'}" role="img" aria-label="${up ? 'up' : 'down'} ${amount}">${up ? '▲ +' : '▼ −'}${amount}</span>`;
      },
      save() {
        const keys = Object.keys(displayed).filter(key =>
          displayed[key].value !== snapshot[key]?.value || displayed[key].delta !== snapshot[key]?.delta);
        if (!keys.length) return;
        Object.assign(snapshot, displayed);
        try {
          const raw = JSON.stringify(snapshot);
          globalThis.localStorage.setItem(statChangesKey, raw);
          lastStored = raw;
        } catch { /* The current display remains available in memory. */ }
      },
    };
  };
}
