import { trainingStats } from './training-stats.js';

// Stages are ordered by their starting Size. For the original three stages,
// keep Lean, Built, and King at 0, 40, and 80.
export const avatarStages = [
  { minSize: 0, image: 'assets/avatar/stage-lean.webp' },
  { minSize: 20, image: 'assets/avatar/stage-lean-built.webp' },
  { minSize: 40, image: 'assets/avatar/stage-built.webp' },
  { minSize: 60, image: 'assets/avatar/stage-built-king.webp' },
  { minSize: 80, image: 'assets/avatar/stage-king.webp' },
];

export function selectAvatarStage(size, stages = avatarStages) {
  const index = Math.max(0, stages.findLastIndex(stage => size >= stage.minSize));
  const current = stages[index];
  const next = stages[index + 1];
  const blend = next ? Math.max(0, (size - current.minSize) / (next.minSize - current.minSize)) : 0;
  return { current, next, blend };
}

export function progressAvatar(history, date, stages = avatarStages) {
  const stats = trainingStats(history, date);
  if (!stats) return '<section class="panel"><h2>Training profile</h2><p>Log your first set to reveal your training avatar.</p></section>';
  const { current, next, blend } = selectAvatarStage(stats.size, stages);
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
    </div>
  </section>`;
}
