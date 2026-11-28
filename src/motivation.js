const tracks = [
  ['walk-in', 'Walk-in rhythm', '108 BPM', 'Find your stride on the way to the rack.'],
  ['second-wind', 'Second wind', '128 BPM', 'A quicker beat for the next round.'],
];

export function motivationView() {
  return `<article class="motivation" aria-labelledby="motivation-title">
    <h1 id="motivation-title">Motivation</h1>
    <div class="motivation-grid">
      <section class="motivation-film">
        <h2>Before the first rep</h2>
        <video controls playsinline preload="none" poster="./assets/hero-training.webp" aria-label="Before the first rep, a 12-second gym film">
          <source src="./assets/motivation/first-rep.mp4" type="video/mp4">
        </video>
        <details><summary>Film transcript</summary><p>Over an instrumental beat, three gym images carry these words. “Walk through the door. Choose one clean rep. Build from there.”</p></details>
      </section>
      <section class="motivation-music"><h2>Training tracks</h2>
        ${tracks.map(([file, title, tempo, cue]) => `<div class="motivation-track">
          <h3>${title}</h3><span>${tempo}</span><p>${cue}</p>
          <audio controls preload="none" src="./assets/motivation/${file}.mp3" aria-label="${title}"></audio>
        </div>`).join('')}
      </section>
    </div>
    <section class="motivation-quotes"><h2>Between sets</h2>
      <blockquote>“On the days the bar feels heavy, showing up still counts.”</blockquote>
      <blockquote>“Leave one good rep in your memory. Come back and build on it.”</blockquote>
      <blockquote>“Write down today’s weight. Someday it’ll be your warm-up.”</blockquote>
    </section>
  </article>`;
}
