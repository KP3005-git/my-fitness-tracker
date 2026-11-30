import { icon } from './icons.js';
import { rules, trainingStats } from './training-stats.js';

export const avatarStages = [
  { id: 'lean', minimum: 0, image: 'assets/avatar/stage-lean.webp' },
  { id: 'lean-built', minimum: 25, image: 'assets/avatar/stage-lean-built.webp' },
  { id: 'built', minimum: 41, image: 'assets/avatar/stage-built.webp' },
  { id: 'built-king', minimum: 61, image: 'assets/avatar/stage-built-king.webp' },
  { id: 'king', minimum: 80, image: 'assets/avatar/stage-king.webp' },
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
  const override = row?.stage && stages.find(stage => stage.id === row.stage);
  const portrait = override
    ? {current: override, blend: 0}
    : selectAvatarStage((2 * stats.strength + stats.body) / 3, stages);
  return {stats, portrait, override, notes: row?.notes, defaultBodyweight: options.config?.bodyweightLb == null};
}

const levelBadge = (level, indicator) => `<span class="training-level">Level ${level}</span>${indicator('avatar.level', level)}`;
const stageName = stage => stage.id.split('-').map(word => word[0].toUpperCase() + word.slice(1)).join(' ');
const score = (value, key, indicator) => {
  const rounded = Math.round(value);
  return rounded + indicator('avatar.' + key, rounded);
};
const bar = (name, value, key, indicator) => '<label>' + name + ' · ' + score(value, key, indicator) +
  '<progress value="' + value + '" max="100"></progress></label>';
const xpProgress = ({xp, nextLevelXP}, indicator, label) =>
  `<small>${label} ${xp}${indicator('avatar.xp', xp)} / ${nextLevelXP}</small>
  <progress aria-label="XP toward next level" value="${xp}" max="${nextLevelXP}"></progress>`;
const streakText = ({streak}) => `Streak ${streak.toFixed(1)}x`;
const waistHint = stats => stats.needsWaist ? '<small>Add waist for accuracy</small>' : '';
const stageProgressText = ({next, blend}, indicator) => {
  const percent = Math.min(99, Math.round(blend * 100));
  return `${percent}%${indicator('avatar.stageProgress', percent)} toward ${stageName(next)}`;
};
const noIndicator = () => '';

export function progressAvatar(history, date, stages = avatarStages, options, indicator = noIndicator) {
  const {stats, portrait, override, notes, defaultBodyweight} = avatarProfile(history, date, stages, options);
  const {current, next, blend} = portrait;
  const coachNote = notes
    ? '<small>' + notes.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;') + '</small>'
    : '';
  const weightNote = defaultBodyweight ? `<small>Strength uses a default bodyweight of ${rules.bodyweightLb} lb.</small>` : '';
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
      ${xpProgress(stats, indicator, 'XP to next level ·')}
      <small>${streakText(stats)}</small>
      ${bar('Strength', stats.strength, 'strength', indicator)}
      ${bar('Body', stats.body, 'body', indicator)}
      ${waistHint(stats)}
      <section class="training-stage">
        <h2>Portrait stage <strong>${stageName(current)}</strong></h2>
        ${stageProgress}
      </section>
      ${coachNote}${weightNote}
    </div>
  </section>`;
}

export function avatarSummary(history, date, stages = avatarStages, options, indicator = noIndicator) {
  const {stats, portrait} = avatarProfile(history, date, stages, options);
  const progress = portrait.next ? ' · ' + stageProgressText(portrait, indicator) : '';
  return `<a class="panel training-summary" href="#avatar">
    ${icon('avatar')}
    <div>
      <div class="training-summary-title"><strong>Kaelen</strong> ${levelBadge(stats.level, indicator)}</div>
      ${xpProgress(stats, indicator, 'XP')}
      <small>${streakText(stats)}${progress}</small>
      <small>Strength ${score(stats.strength, 'strength', indicator)} · Body ${score(stats.body, 'body', indicator)}</small>
      ${waistHint(stats)}
    </div>
    <span class="training-summary-action">View avatar</span>
  </a>`;
}
