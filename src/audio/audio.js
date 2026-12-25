import { createMusic } from './music.js';
import { createVoices } from './voices.js';
import { depthOf } from '../sim/stages.js';

const VOLUME = 0.65;
const SOUND_KEY = 'echo-beam-sound';

export class AudioEngine {
  constructor() {
    this.context = null;
    this.master = null;
    this.music = null;
    this.voices = null;
    this.muted = readMuted();
  }

  unlock() {
    if (this.context) {
      if (this.context.state !== 'running') this.context.resume();
      return;
    }
    const context = new AudioContext();
    this.context = context;
    const limiter = context.createDynamicsCompressor();
    limiter.connect(context.destination);
    this.master = context.createGain();
    this.master.gain.value = this.muted ? 0 : VOLUME;
    this.master.connect(limiter);
    this.music = createMusic(context, this.master);
    this.voices = createVoices(context, this.master);
    this.voices.load();
  }

  setMuted(value) {
    this.muted = value;
    if (this.master) this.master.gain.value = value ? 0 : VOLUME;
    try {
      localStorage.setItem(SOUND_KEY, value ? 'off' : 'on');
    } catch {
      // Private browsing: the choice lasts until the page closes.
    }
  }

  /** calm: a menu, pause or reward screen is open. place: the player's position among the racers. */
  update(state, calm, place) {
    if (!this.context || this.context.state !== 'running') return;
    const now = this.context.currentTime;
    const hunters = state.cave.devourers.filter((item) => item.active).length;
    const danger = Math.max(0, Math.min(1, 1 - state.player.health / 200 + hunters * 0.06 + (state.lastChance === null ? 0 : 0.6)));
    if (!calm) this.voices.follow(state, place, state.rivals.length + 1);
    this.music.setVolume((calm ? 0.7 : 1) * (this.voices.speaking ? 0.45 : 1), now);
    this.music.tick(now, calm ? 0 : Math.min(4, depthOf(state.caveIndex) + 1 + (state.caveIndex % 4 > 1 ? 1 : 0)), calm ? 0 : danger);
  }

  /** talk: false behind the menu, where the demo race stays quiet. */
  handleEvents(events, talk) {
    if (!this.context || this.context.state !== 'running') return;
    if (talk) this.voices.handleEvents(events);
    for (const event of events) {
      if (event.type === 'lumen') this.note(event);
      else if (event.type === 'dash') this.blip(310, 0.14, 'triangle', 0.09);
      else if (event.type === 'wallBurn') this.noise(0.16, 700, 0.09);
      else if (event.type === 'devourer' || event.type === 'devourerWake') this.blip(88, 0.28, 'sawtooth', 0.1);
      else if (event.type === 'merge') this.chord([220, 277.18, 329.63], 0.55, 0.11);
      else if (event.type === 'cavern') this.chord([261.63, 392, 523.25], 0.35, 0.08);
      else if (event.type === 'win') this.chord([329.63, 415.3, 493.88, 659.25], 1.1, 0.1);
      else if (event.type === 'out') this.noise(0.7, 260, 0.12);
      else if (event.type === 'rockfall') this.noise(0.22, 420, 0.1);
      else if (event.type === 'steal') this.blip(523, 0.16, 'square', 0.05);
      else if (event.type === 'mineFuse') this.blip(1180, 0.12, 'square', 0.035);
      else if (event.type === 'mineBlast') this.noise(0.5, 380, 0.14);
      else if (event.type === 'hurdleHit') this.hit();
      else if (event.type === 'robbed' || event.type === 'rockHit') this.blip(120, 0.3, 'sawtooth', 0.11);
      else if (event.type === 'shielded') this.chord([523.25, 783.99], 0.3, 0.07);
      else if (event.type === 'secondWind') this.chord([220, 329.63, 440, 659.25], 0.8, 0.1);
      else if (event.type === 'lastChance') this.chord([466.16, 440, 415.3], 0.4, 0.1);
    }
  }

  hit() {
    this.noise(0.22, 1500, 0.12);
    this.blip(150, 0.32, 'sawtooth', 0.12);
  }

  note(event) {
    const scale = [220, 261.63, 293.66, 329.63, 392];
    const octave = Math.min(2, Math.floor((event.note - 1) / scale.length));
    const frequency = scale[(event.note - 1) % scale.length] * (1 + octave);
    this.blip(frequency, 0.24, 'sine', 0.1);
  }

  blip(frequency, duration, type, volume) {
    const context = this.context;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const now = context.currentTime;
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, now);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(30, frequency * 0.72), now + duration);
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    oscillator.connect(gain);
    gain.connect(this.master);
    oscillator.start(now);
    oscillator.stop(now + duration + 0.02);
  }

  chord(frequencies, duration, volume) {
    frequencies.forEach((frequency, index) => {
      const context = this.context;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const now = context.currentTime + index * 0.05;
      oscillator.type = 'sine';
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(volume, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      oscillator.connect(gain);
      gain.connect(this.master);
      oscillator.start(now);
      oscillator.stop(now + duration + 0.05);
    });
  }

  noise(duration, cutoff, volume) {
    const context = this.context;
    const frames = Math.floor(context.sampleRate * duration);
    const buffer = context.createBuffer(1, frames, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let index = 0; index < frames; index += 1) data[index] = (index * 1103515245 % 32768) / 32768 - 0.5;
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const gain = context.createGain();
    source.buffer = buffer;
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    gain.gain.setValueAtTime(volume, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.start();
  }
}

function readMuted() {
  try {
    return localStorage.getItem(SOUND_KEY) === 'off';
  } catch {
    return false;
  }
}
