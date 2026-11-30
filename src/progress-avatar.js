import { trainingStats } from './training-stats.js';

export function progressAvatar(history, date) {
  const stats = trainingStats(history, date);
  if (!stats) return '<section class="panel"><h2>Training profile</h2><p>Log your first set to reveal your training avatar.</p></section>';
  const bar = (name, value) => '<label>' + name + ' · ' + Math.round(value) +
    '<progress value="' + value + '" max="100"></progress></label>';
  return '<section class="panel training-profile"><svg viewBox="0 0 100 150" aria-hidden="true">' +
    '<ellipse cx="50" cy="143" rx="33" ry="4" fill="#172740"/><g class="idle-athlete">' +
    '<path d="M35 80h30l3 57-11 2-7-42-7 42-11-2z" fill="#35445d"/>' +
    '<g transform="translate(50 0) scale(' + (0.8 + stats.stage * 0.12) + ' 1)">' +
    '<path d="M-17 37q-14 0-16 22l-7 27q0 7 7 4l13-26 5-13h30l5 13 13 26q7 3 7-4l-7-27q-2-22-16-22z" fill="#ba845e"/>' +
    '<path d="M-14 33l-8 7 5 42q17 9 34 0l5-42-8-7q-14 16-28 0z" fill="#438cf5"/>' +
    '<path d="M-6 26h12v10q-6 6-12 0z" fill="#aa7552"/><rect x="-10" y="8" width="20" height="22" rx="8" fill="#d69b71"/>' +
    '<path d="M-10 17q-4-17 11-14 12-1 10 13l-5-6-15 3z" fill="#302824"/></g></g></svg>' +
    '<div><h2>Kaelen · Level ' + stats.level + '</h2>' + bar('Strength', stats.strength) +
    bar('Size', stats.size) + bar('XP to next level', stats.xp) + '</div></section>';
}
