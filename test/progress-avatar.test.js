import test from 'node:test';
import assert from 'node:assert/strict';
import { avatarStages, selectAvatarStage } from '../src/progress-avatar.js';

test('five default portraits start at the configured Size thresholds', () => {
  const expected = ['lean', 'lean-built', 'built', 'built-king', 'king'];
  assert.equal(avatarStages.length, expected.length);

  for (const [index, name] of expected.entries()) {
    const { current, next, blend } = selectAvatarStage(index * 20);
    assert.equal(current.image, 'assets/avatar/stage-' + name + '.webp');
    assert.equal(next, avatarStages[index + 1]);
    assert.equal(blend, 0);
  }

  assert.deepEqual(selectAvatarStage(45), {
    current: avatarStages[2], next: avatarStages[3], blend: 0.25,
  });
  assert.ok(selectAvatarStage(59.9).blend > 0.99);
  assert.equal(selectAvatarStage(100).current, avatarStages[4]);
});

test('blending also works with the three original portraits and custom thresholds', () => {
  const [lean, , built, , king] = avatarStages;
  const fallback = [lean, built, king];
  assert.deepEqual(selectAvatarStage(30, fallback), { current: lean, next: built, blend: 0.75 });
  assert.deepEqual(selectAvatarStage(60, fallback), { current: built, next: king, blend: 0.5 });
  assert.deepEqual(selectAvatarStage(80, fallback), { current: king, next: undefined, blend: 0 });

  const final = { ...king, minSize: 95 };
  assert.deepEqual(selectAvatarStage(51, [lean, { ...built, minSize: 7 }, final]), {
    current: { ...built, minSize: 7 }, next: final, blend: 0.5,
  });
  assert.deepEqual(selectAvatarStage(50, [lean]), { current: lean, next: undefined, blend: 0 });
});
