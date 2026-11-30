import { icon } from './icons.js';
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

function avatarProfile(history, date, stages,
  {rows, config, standards, deviceBodyweightLb} = {}) {
  const row = rows?.reduce((latest, score) =>
    score.date <= date && (!latest || score.date >= latest.date) ? score : latest, null);
  const stale = row && daysBetween(date, row.date) > (config?.staleDays ?? rules.staleDays);
  const sheetScore = stale ? null : row;
  const bodyweightLb = row?.bodyweightLb ?? config?.bodyweightLb ?? deviceBodyweightLb;
  const stats = sheetScore ?? trainingStats(history, date, {config, standards, bodyweightLb});
  const override = sheetScore?.stage && stages.find(stage => stage.id === sheetScore.stage);
  const portrait = stats && (override
    ? {current: override, blend: 0}
    : selectAvatarStage(portraitProgress(stats, config), stages));
  return {stats, portrait, override, stale, notes: sheetScore?.notes, defaultBodyweight: !sheetScore && bodyweightLb == null};
}

const levelBadge = (level, indicator) => `<span class="training-level">Level ${level}</span>${indicator('avatar.level', level)}`;
const stageName = stage => stage.id.split('-').map(word => word[0].toUpperCase() + word.slice(1)).join(' ');
const score = (value, key, indicator) => {
  const rounded = Math.round(value);
  return rounded + indicator('avatar.' + key, rounded);
};
const bar = (name, value, key, indicator) => '<label>' + name + ' · ' + score(value, key, indicator) +
  '<progress value="' + value + '" max="100"></progress></label>';
const stageProgressText = ({next, blend}, indicator) => {
  const percent = Math.min(99, Math.round(blend * 100));
  return `${percent}%${indicator('avatar.stageProgress', percent)} toward ${stageName(next)}`;
};
const noIndicator = () => '';

export function progressAvatar(history, date, stages = avatarStages, options, indicator = noIndicator) {
  const {stats, portrait, override, stale, notes, defaultBodyweight} = avatarProfile(history, date, stages, options);
  const staleNote = stale ? '<small>Sheet score is stale.</small>' : '';
  if (!stats) return '<section class="panel training-empty"><h1>Avatar</h1><p>Log your first set to reveal your training avatar.</p>' +
    staleNote + '</section>';
  const {current, next, blend} = portrait;
  const coachNote = notes
    ? '<small>' + notes.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;') + '</small>'
    : '';
  const weightNote = defaultBodyweight ? '<small>Strength uses a default bodyweight of 210 lb.</small>' : '';
  const stageProgress = override ? '<p>The Avatar sheet locks the portrait to this stage.</p>'
    : next ? `<label>${stageProgressText(portrait, indicator)}
        <progress value="${blend}" max="1"></progress></label>`
      : '<p>Final portrait stage reached.</p>';
  return `<section class="panel training-profile">
    <div class="training-portrait">
      <img src="./${current.image}" width="864" height="1152" alt="Kaelen at the ${stageName(current)} stage">
      ${blend > 0 ? `<img class="training-portrait-next" src="./${next.image}" width="864" height="1152" alt="" style="opacity:${blend}">` : ''}
    </div>
    <div class="training-details">
      <h1>Kaelen ${levelBadge(stats.level, indicator)}</h1>
      ${bar('XP to next level', stats.xp, 'xp', indicator)}
      ${bar('Strength', stats.strength, 'strength', indicator)}
      ${bar('Size', stats.size, 'size', indicator)}
      <section class="training-stage">
        <h2>Portrait stage <strong>${stageName(current)}</strong></h2>
        ${stageProgress}
      </section>
      ${staleNote}${coachNote}${weightNote}
    </div>
  </section>`;
}

export function avatarSummary(history, date, stages = avatarStages, options, indicator = noIndicator) {
  const {stats, portrait} = avatarProfile(history, date, stages, options);
  const progress = portrait?.next ? ' · ' + stageProgressText(portrait, indicator) : '';
  return `<a class="panel training-summary" href="#avatar">
    ${icon('avatar')}
    <div>
      <div class="training-summary-title"><strong>Kaelen</strong> ${stats ? levelBadge(stats.level, indicator) : ''}</div>
      ${stats ? `<small>Strength ${score(stats.strength, 'strength', indicator)} · Size ${score(stats.size, 'size', indicator)}</small>
      <small>XP ${score(stats.xp, 'xp', indicator)}${progress}</small>` : ''}
    </div>
    <span class="training-summary-action">View avatar</span>
  </a>`;
}
