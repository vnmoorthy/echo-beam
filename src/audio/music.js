const TEMPO = 108;
const STEP_TIME = 60 / TEMPO / 4;
const LOOKAHEAD = 0.28;

// Semitones above A. Eight bars: Am  F  C  G  Am  F  Dm  E.
const BARS = [
  { bass: 0, chord: [0, 3, 7, 14] },
  { bass: -4, chord: [-4, 0, 3, 7] },
  { bass: 3, chord: [3, 7, 10, 14] },
  { bass: -2, chord: [-2, 2, 5, 12] },
  { bass: 0, chord: [0, 3, 10, 14] },
  { bass: -4, chord: [-4, 3, 7, 12] },
  { bass: 5, chord: [5, 8, 12, 15] },
  { bass: -5, chord: [-5, -1, 2, 7] }
];
const ARP = [0, 1, 2, 3, 2, 1, 3, 2, 0, 2, 1, 3, 2, 3, 1, 2];
const BASS_LINE = [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 2];
// [bar, step, semitone, length in steps]
const LEAD = [
  [0, 0, 24, 6], [0, 6, 22, 2], [0, 8, 19, 8], [1, 4, 15, 4], [1, 8, 19, 8],
  [2, 0, 22, 6], [2, 6, 19, 2], [2, 8, 15, 8], [3, 4, 14, 4], [3, 8, 17, 8],
  [4, 0, 24, 6], [4, 6, 26, 2], [4, 8, 27, 8], [5, 4, 26, 4], [5, 8, 24, 8],
  [6, 0, 20, 6], [6, 6, 24, 2], [6, 8, 27, 8], [7, 0, 26, 8], [7, 8, 23, 8]
];

const note = (semitone, base = 220) => base * 2 ** (semitone / 12);

/**
 * The soundtrack, written as notes and played by oscillators. No samples.
 * Level 0 is the menu; each stage adds a layer. Works on a live or an offline audio context.
 */
export function createMusic(context, destination) {
  const bus = gainNode(1, destination);
  const pump = gainNode(1, bus);
  const tone = context.createBiquadFilter();
  tone.type = 'lowpass';
  tone.frequency.value = 900;
  tone.Q.value = 2;
  tone.connect(pump);

  const reverb = context.createConvolver();
  reverb.buffer = roomImpulse();
  reverb.connect(gainNode(0.5, bus));
  const echo = context.createDelay(1);
  echo.delayTime.value = STEP_TIME * 3;
  const feedback = gainNode(0.42, echo);
  echo.connect(feedback);
  echo.connect(gainNode(0.5, bus));
  echo.connect(reverb);
  const hiss = noiseBuffer(0.5);

  let step = 0;
  let nextTime = null;

  function gainNode(value, target) {
    const node = context.createGain();
    node.gain.value = value;
    if (target) node.connect(target);
    return node;
  }

  function noiseBuffer(seconds) {
    const buffer = context.createBuffer(1, Math.floor(context.sampleRate * seconds), context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let index = 0; index < data.length; index += 1) data[index] = Math.random() * 2 - 1;
    return buffer;
  }

  function roomImpulse() {
    const seconds = 2.2;
    const buffer = context.createBuffer(2, Math.floor(context.sampleRate * seconds), context.sampleRate);
    for (let channel = 0; channel < 2; channel += 1) {
      const data = buffer.getChannelData(channel);
      for (let index = 0; index < data.length; index += 1) data[index] = (Math.random() * 2 - 1) * (1 - index / data.length) ** 3.2 * 0.5;
    }
    return buffer;
  }

  function voice({ type, frequency, time, length, volume, attack = 0.005, targets, detune = 0, glideFrom }) {
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    oscillator.type = type;
    oscillator.detune.value = detune;
    oscillator.frequency.setValueAtTime(glideFrom || frequency, time);
    if (glideFrom) oscillator.frequency.exponentialRampToValueAtTime(frequency, time + Math.min(0.09, length));
    envelope.gain.setValueAtTime(0.0001, time);
    envelope.gain.linearRampToValueAtTime(volume, time + attack);
    envelope.gain.exponentialRampToValueAtTime(0.0001, time + Math.max(attack + 0.02, length));
    oscillator.connect(envelope);
    for (const target of targets) envelope.connect(target);
    oscillator.start(time);
    oscillator.stop(time + length + 0.05);
  }

  function noiseHit(time, length, volume, frequency, type) {
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const envelope = context.createGain();
    source.buffer = hiss;
    filter.type = type;
    filter.frequency.value = frequency;
    envelope.gain.setValueAtTime(volume, time);
    envelope.gain.exponentialRampToValueAtTime(0.0001, time + length);
    source.connect(filter);
    filter.connect(envelope);
    envelope.connect(bus);
    if (type === 'bandpass') envelope.connect(reverb);
    source.start(time);
    source.stop(time + length + 0.02);
  }

  function kick(time) {
    voice({ type: 'sine', frequency: 44, glideFrom: 150, time, length: 0.32, volume: 0.46, targets: [bus] });
    pump.gain.setValueAtTime(0.45, time);
    pump.gain.linearRampToValueAtTime(1, time + STEP_TIME * 3);
  }

  function playStep(time, level) {
    const beat = step % 16;
    const bar = Math.floor(step / 16) % 8;
    const { bass, chord } = BARS[bar];
    if (beat === 0) {
      for (const semitone of chord) {
        for (const detune of [-7, 7]) {
          voice({ type: 'sawtooth', frequency: note(semitone), time, length: STEP_TIME * 17, volume: level > 0 ? 0.04 : 0.055, attack: 0.35, detune, targets: [tone, reverb] });
        }
      }
    }
    if (level > 0 || beat % 2 === 0) {
      const octave = level >= 3 && beat % 4 === 3 ? 24 : 12;
      voice({ type: 'triangle', frequency: note(chord[ARP[beat]] + octave), time, length: 0.2, volume: 0.15, targets: [pump, echo] });
    }
    if (level >= 1) {
      if (beat % 4 === 0) kick(time);
      const hit = BASS_LINE[beat];
      if (hit) voice({ type: 'sawtooth', frequency: note(bass + (hit === 2 ? 12 : 0), 55), time, length: STEP_TIME * 1.7, volume: 0.17, targets: [tone] });
    }
    if (level >= 2) {
      if (beat % 4 === 2) noiseHit(time, 0.09, 0.075, 8200, 'highpass');
      if (beat % 2 === 1) noiseHit(time, 0.03, 0.03, 9500, 'highpass');
      if (beat === 4 || beat === 12) noiseHit(time, 0.17, 0.2, 1700, 'bandpass');
    }
    if (level >= 3) {
      for (const [atBar, atStep, semitone, steps] of LEAD) {
        if (atBar !== bar || atStep !== beat) continue;
        voice({ type: 'sawtooth', frequency: note(semitone), time, length: STEP_TIME * steps, volume: 0.13, attack: 0.03, detune: 5, targets: [tone, echo, reverb] });
        voice({ type: 'square', frequency: note(semitone), time, length: STEP_TIME * steps, volume: 0.055, attack: 0.03, detune: -5, targets: [tone, echo] });
      }
    }
    if (level >= 4) {
      if (beat % 2 === 0) voice({ type: 'square', frequency: note(chord[ARP[(beat + 5) % 16]] + 24), time, length: 0.12, volume: 0.03, targets: [pump, echo] });
      if (bar % 4 === 3 && beat >= 12) noiseHit(time, 0.12, 0.08 + (beat - 12) * 0.03, 1500 + beat * 60, 'bandpass');
    }
    step += 1;
  }

  return {
    /** Queue the notes due soon. Call every frame, or once per moment of an offline render. */
    tick(now, level, tension = 0) {
      if (nextTime === null || nextTime < now - 0.2) nextTime = now + 0.06;
      tone.frequency.setTargetAtTime(750 + level * 420 + tension * 2200, now, 0.4);
      while (nextTime < now + LOOKAHEAD) {
        playStep(nextTime, level);
        nextTime += STEP_TIME;
      }
    },
    setVolume(value, now) {
      bus.gain.setTargetAtTime(value, now, 0.25);
    }
  };
}
