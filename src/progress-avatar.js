import { icon } from './icons.js';
import { nextTier, rules, STRENGTH_TIERS, tierFor, trainingStats } from './training-stats.js';

export const avatarStages = [
  { id: 'rookie', label: 'Rookie', minimum: 0, image: 'assets/avatar/stage-rookie.webp' },
  { id: 'lean', label: 'Lean', minimum: 10, image: 'assets/avatar/stage-lean.webp' },
  { id: 'lean-built', label: 'Lean-Built', minimum: 20, image: 'assets/avatar/stage-lean-built.webp' },
  { id: 'athletic', label: 'Athletic', minimum: 30, image: 'assets/avatar/stage-athletic.webp' },
  { id: 'built', label: 'Built', minimum: 40, image: 'assets/avatar/stage-built.webp' },
  { id: 'strong', label: 'Strong', minimum: 50, image: 'assets/avatar/stage-strong.webp' },
  { id: 'shredded', label: 'Shredded', minimum: 60, image: 'assets/avatar/stage-shredded.webp' },
  { id: 'built-king', label: 'Built-King', minimum: 70, image: 'assets/avatar/stage-built-king.webp' },
  { id: 'king', label: 'King', minimum: 80, image: 'assets/avatar/stage-king.webp' },
  { id: 'titan', label: 'Titan', minimum: 90, image: 'assets/avatar/stage-titan.webp' },
];

export function selectAvatarStage(progress, stages = avatarStages) {
  const index = Math.max(0, stages.findLastIndex(stage => progress >= stage.minimum));
  const current = stages[index];
  const next = stages[index + 1];
  const blend = next ? Math.max(0, (progress - current.minimum) / (next.minimum - current.minimum)) : 0;
  return { current, next, blend };
}

function avatarProfile(history, date, stages, options = {}) {
  const row = options.rows?.reduce((latest, entry) =>
    entry.date <= date && (!latest || entry.date >= latest.date) ? entry : latest, null);
  const stats = trainingStats(history, date, options);
  const stageId = typeof row?.stage === 'string' ? row.stage.trim().toLowerCase() : '';
  const override = stageId && stages.find(stage => stage.id === stageId);
  const portrait = override
    ? {current: override, blend: 0}
    : selectAvatarStage((2 * stats.strength + stats.body) / 3, stages);
  return {stats, portrait, override, notes: row?.notes, defaultBodyweight: options.config?.bodyweightLb == null};
}

const levelBadge = (level, indicator) => `<span class="training-level">Level ${level}</span>${indicator('avatar.level', level)}`;
const stageName = stage => stage.label ?? stage.id.split('-')
  .map(word => word[0].toUpperCase() + word.slice(1)).join(' ');
const stageNumber = (stage, stages) => `Stage ${stages.indexOf(stage) + 1}/${stages.length}`;
const score = (value, key, indicator) => {
  const rounded = Math.round(value);
  return rounded + indicator('avatar.' + key, rounded);
};
const bar = (name, value, key, indicator) => '<label>' + name + ' · ' + score(value, key, indicator) +
  '<progress value="' + value + '" max="100"></progress></label>';
function strengthBar(value, indicator) {
  const current = tierFor(value);
  const next = nextTier(value);
  const hint = next ? `${Math.ceil(next.minimum - value)} to ${next.label}` : `${current.label} is the top tier.`;
  const segments = STRENGTH_TIERS.map((tier, index) => {
    const maximum = STRENGTH_TIERS[index + 1]?.minimum ?? 100;
    const width = maximum - tier.minimum;
    const filled = Math.min(1, Math.max(0, (value - tier.minimum) / width)) * 100;
    const active = tier === current ? ' is-current' : '';
    return `<span class="training-strength-segment${active}" style="--tier-width:${width}%;--tier-fill:${filled}%"></span>`;
  }).join('');
  return `<details class="training-strength">
    <summary>
      <span class="training-strength-label"><span>Strength · ${score(value, 'strength', indicator)} · ${current.label}</span></span>
      <span class="training-strength-bar" aria-hidden="true">${segments}</span>
    </summary>
    <span class="training-strength-hint">${hint}</span>
  </details>`;
}
const xpProgress = ({xp, totalXP, nextLevelXP}, indicator, label) =>
  `<small>${label} ${xp}${indicator('avatar.totalXP', totalXP)} / ${nextLevelXP}</small>
  <progress aria-label="XP toward next level" value="${xp}" max="${nextLevelXP}"></progress>`;
const streakText = ({streak}) => `Streak ${streak.toFixed(1)}x`;
const waistHint = stats => stats.needsWaist ? '<small>Add waist for accuracy</small>' : '';
const stageProgressText = ({current, next, blend}, stages, indicator) => {
  const percent = Math.min(99, Math.round(blend * 100));
  // Count completed bands so the delta stays in percentage points across stage changes.
  const delta = indicator('avatar.totalStageProgress', stages.indexOf(current) * 100 + percent);
  return next ? `${percent}%${delta} toward ${stageName(next)}` : '';
};
const noIndicator = () => '';

export function progressAvatar(history, date, stages = avatarStages, options, indicator = noIndicator) {
  const {stats, portrait, override, notes, defaultBodyweight} = avatarProfile(history, date, stages, options);
  const {current, next, blend} = portrait;
  const coachNote = notes
    ? '<small>' + notes.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;') + '</small>'
    : '';
  const weightNote = defaultBodyweight ? `<small>Strength uses a default bodyweight of ${rules.bodyweightLb} lb.</small>` : '';
  const progress = override ? '' : stageProgressText(portrait, stages, indicator);
  const stageProgress = override ? '<p>The Avatar sheet locks the portrait to this stage.</p>'
    : next ? `<label>${progress}
        <progress value="${blend}" max="1"></progress></label>`
      : '<p>Final portrait stage reached.</p>';
  return `<section class="panel training-profile">
    <div class="training-portrait">
      <img src="./${current.image}" width="864" height="1152" alt="Kaelen at the ${stageName(current)} stage">
    </div>
    <div class="training-details">
      <h1>Kaelen ${levelBadge(stats.level, indicator)}</h1>
      ${xpProgress(stats, indicator, 'XP to next level ·')}
      <small>${streakText(stats)}</small>
      ${strengthBar(stats.strength, indicator)}
      ${bar('Body', stats.body, 'body', indicator)}
      ${waistHint(stats)}
      <section class="training-stage">
        <h2>${stageNumber(current, stages)}, <strong>${stageName(current)}</strong></h2>
        ${stageProgress}
      </section>
      ${coachNote}${weightNote}
    </div>
  </section>`;
}

export function avatarSummary(history, date, stages = avatarStages, options, indicator = noIndicator) {
  const {stats, portrait, override} = avatarProfile(history, date, stages, options);
  const progress = override ? '' : stageProgressText(portrait, stages, indicator);
  return `<a class="panel training-summary" href="#avatar">
    ${icon('avatar')}
    <div>
      <div class="training-summary-title"><strong>Kaelen</strong> ${levelBadge(stats.level, indicator)}</div>
      ${xpProgress(stats, indicator, 'XP')}
      <small>${streakText(stats)}</small>
      <small>${stageNumber(portrait.current, stages)}, ${stageName(portrait.current)}${progress ? ' · ' + progress : ''}</small>
      <small>Strength ${score(stats.strength, 'strength', indicator)} · Body ${score(stats.body, 'body', indicator)}</small>
      ${waistHint(stats)}
    </div>
    <span class="training-summary-action">View avatar</span>
  </a>`;
}
