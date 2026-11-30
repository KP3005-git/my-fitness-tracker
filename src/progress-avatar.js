import { daysBetween, rules, trainingStats } from './training-stats.js';

// minSize is the existing stage threshold field. It now applies to progress.
export const avatarStages = [
  { id: 'lean', minSize: 0, image: 'assets/avatar/stage-lean.webp' },
  { id: 'lean-built', minSize: 20, image: 'assets/avatar/stage-lean-built.webp' },
  { id: 'built', minSize: 40, image: 'assets/avatar/stage-built.webp' },
  { id: 'built-king', minSize: 60, image: 'assets/avatar/stage-built-king.webp' },
  { id: 'king', minSize: 80, image: 'assets/avatar/stage-king.webp' },
];

export const stageWeightDefaults = { stageStrengthWeight: 1, stageSizeWeight: 1 };

function portraitProgress({strength, size}, config) {
  const weight = key => {
    const value = config?.[key];
    return Number.isFinite(value) && value >= 0 ? value : stageWeightDefaults[key];
  };
  const strengthWeight = weight('stageStrengthWeight');
  const sizeWeight = weight('stageSizeWeight');
  const scale = Math.max(strengthWeight, sizeWeight);
  if (scale === 0) return (strength + size) / 2;
  const strengthPart = strengthWeight / scale;
  const sizePart = sizeWeight / scale;
  return (strength * strengthPart + size * sizePart) / (strengthPart + sizePart);
}

export function selectAvatarStage(progress, stages = avatarStages) {
  const index = Math.max(0, stages.findLastIndex(stage => progress >= stage.minSize));
  const current = stages[index];
  const next = stages[index + 1];
  const blend = next ? Math.max(0, (progress - current.minSize) / (next.minSize - current.minSize)) : 0;
  return { current, next, blend };
}

export function progressAvatar(history, date, stages = avatarStages,
  {rows, config, standards, deviceBodyweightLb} = {}) {
  const row = rows?.reduce((latest, score) =>
    score.date <= date && (!latest || score.date >= latest.date) ? score : latest, null);
  const stale = row && daysBetween(date, row.date) > (config?.staleDays ?? rules.staleDays);
  const sheetScore = stale ? null : row;
  const bodyweightLb = row?.bodyweightLb ?? config?.bodyweightLb ?? deviceBodyweightLb;
  const stats = sheetScore ?? trainingStats(history, date, {config, standards, bodyweightLb});
  const staleNote = stale ? '<small>Sheet score is stale.</small>' : '';
  if (!stats) return '<section class="panel"><h2>Training profile</h2><p>Log your first set to reveal your training avatar.</p>' +
    staleNote + '</section>';
  const override = sheetScore?.stage && stages.find(stage => stage.id === sheetScore.stage);
  const { current, next, blend } = override
    ? {current: override, blend: 0}
    : selectAvatarStage(portraitProgress(stats, config), stages);
  const coachNote = sheetScore?.notes
    ? '<small>' + sheetScore.notes.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;') + '</small>'
    : '';
  const weightNote = !sheetScore && bodyweightLb == null ? '<small>Strength uses a default bodyweight of 210 lb.</small>' : '';
  const bar = (name, value) => '<label>' + name + ' · ' + Math.round(value) +
    '<progress value="' + value + '" max="100"></progress></label>';
  return `<section class="panel training-profile">
    <div class="training-portrait" aria-hidden="true">
      <img src="./${current.image}" width="864" height="1152" alt="">
      ${blend > 0 ? `<img class="training-portrait-next" src="./${next.image}" width="864" height="1152" alt="" style="opacity:${blend}">` : ''}
    </div>
    <div>
      <h2>Kaelen <span class="training-level">Level ${stats.level}</span></h2>
      ${bar('Strength', stats.strength)}
      ${bar('Size', stats.size)}
      ${bar('XP to next level', stats.xp)}
      ${staleNote}${coachNote}${weightNote}
    </div>
  </section>`;
}
