const chords = [[45,52,57,60,64], [41,48,53,57,60], [48,55,60,64,67], [43,50,55,59,62]];
const phrases = [[0,2,3,4,2], [0,2,4,3,2], [0,2,3,4,3], [0,1,2,4,3]];

export function soundscape() {
  const context = new AudioContext();
  const music = context.createGain();
  const effects = context.createGain();
  music.gain.value = effects.gain.value = 0;
  music.connect(context.destination);
  effects.connect(context.destination);
  let bar = 0;
  let next = 0;
  let lastClack = -1;

  function tone(bus: GainNode, time: number, frequency: number, length: number, volume: number, partials: number[]) {
    const shape = context.createGain();
    shape.gain.setValueAtTime(.0001, time);
    shape.gain.exponentialRampToValueAtTime(volume, time + .007);
    shape.gain.exponentialRampToValueAtTime(.0001, time + length);
    shape.connect(bus);
    partials.forEach((multiplier, index) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.frequency.value = frequency * multiplier;
      gain.gain.value = 1 / (index + 1) ** 2;
      oscillator.connect(gain).connect(shape);
      oscillator.start(time);
      oscillator.stop(time + length + .01);
      oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); if (index === partials.length - 1) shape.disconnect(); };
    });
  }

  const note = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
  setInterval(() => {
    if (context.state !== 'running' || document.hidden) return;
    if (next < context.currentTime) next = context.currentTime + .08;
    if (next > context.currentTime + .55) return;
    if (music.gain.value > .001) {
      const chord = chords[bar % chords.length];
      phrases[bar % phrases.length].forEach((index, i) =>
        tone(music, next + [0,.6,1.17,2.04,2.75][i], note(chord[index] + (i > 2 && bar % 2 === 1 ? 12 : 0)), i === 0 ? 3 : 1.6, i === 0 ? .15 : .09, [1,2,3.007]));
    }
    bar++;
    next += 3.42;
  }, 250);

  return {
    resume: () => context.resume(),
    volume(m: number, s: number) {
      music.gain.setTargetAtTime(m, context.currentTime, .12);
      effects.gain.setTargetAtTime(s, context.currentTime, .04);
    },
    play(kind: string) {
      if (context.state !== 'running') return;
      const now = context.currentTime + .01;
      if (kind === 'place' && now - lastClack < .045) return;
      if (kind === 'place') lastClack = now;
      const cue: Record<string, number[]> = { pick: [810], slide: [420,580], place: [680,980], mistake: [315,247], score: [523,659], round: [440,554,659], turn: [588], finish: [392,494,587,784] };
      (cue[kind] ?? []).forEach((frequency, i) => {
        const ceramic = ['pick','slide','place','mistake'].includes(kind);
        tone(effects, now + i * (ceramic ? .024 : .105), frequency, ceramic ? .09 : .48,
          ceramic ? .075 : .09, ceramic ? [1,2.73,4.89] : [1,2,3]);
      });
    },
  };
}
