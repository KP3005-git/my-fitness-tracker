const quotes = [
  'On the days the bar feels heavy, showing up still counts.',
  'Leave one good rep in your memory. Come back and build on it.',
  'Write down today’s weight. Someday it’ll be your warm-up.',
  'Let your breathing settle before you pick up the weight.',
  'Take the same care with your setup on every set.',
  'Pick one cue for the next set and keep it simple.',
  'Give the last rep the same attention as the first.',
  'If the last set felt rushed, slow down your setup.',
  'A steady descent makes the next rep easier to judge.',
  'Choose a load you can control through the whole rep.',
  'Take a breath and reset your brace between reps.',
  'Use your rest to notice what felt better that set.',
  'Keep enough in reserve to finish with good form.',
  'Set your feet before you think about moving the weight.',
  'A clean rep gives you something to build on next time.',
  'Let the prescribed rest do its job.',
  'Write down what you lifted while it’s fresh.',
  'Match your range of motion from rep to rep.',
  'Make the first rep deliberate and follow its lead.',
  'Finish the set with the same control you started with.',
];

export function setQuoteOrder(date) {
  let seed = 0;
  for (const char of date) seed = (Math.imul(seed, 31) + char.charCodeAt(0)) >>> 0;
  const order = [...quotes];
  for (let end = order.length - 1; end > 0; end--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const pick = Math.floor(seed / 2 ** 32 * (end + 1));
    [order[end], order[pick]] = [order[pick], order[end]];
  }
  return order;
}

export function restIndex(restCounts, lift, slot) {
  // Count earlier set slots across all lifts, then earlier lifts at this slot.
  // Open lifts have unlimited rests, so adding slots never changes existing indices.
  return restCounts.reduce((index, count, i) =>
    index + Math.min(count, slot) + Number(i < lift && slot < count), 0);
}
