export class AudioEngine {
  constructor() {
    this.context = null;
    this.master = null;
    this.droneGain = null;
    this.droneFilter = null;
    this.oscillators = [];
    this.muted = false;
  }

  unlock() {
    if (this.context) {
      if (this.context.state === 'suspended') this.context.resume();
      return;
    }
    const context = new AudioContext();
    this.context = context;
    this.master = context.createGain();
    this.master.gain.value = this.muted ? 0 : 0.65;
    this.master.connect(context.destination);
    this.droneFilter = context.createBiquadFilter();
    this.droneFilter.type = 'lowpass';
    this.droneFilter.frequency.value = 360;
    this.droneGain = context.createGain();
    this.droneGain.gain.value = 0.05;
    this.droneFilter.connect(this.droneGain);
    this.droneGain.connect(this.master);
    for (const frequency of [55, 82.5]) {
      const oscillator = context.createOscillator();
      oscillator.type = 'sawtooth';
      oscillator.frequency.value = frequency;
      oscillator.connect(this.droneFilter);
      oscillator.start();
      this.oscillators.push(oscillator);
    }
  }

  setMuted(value) {
    this.muted = value;
    if (this.master) this.master.gain.value = value ? 0 : 0.65;
  }

  update(state) {
    if (!this.context || this.context.state !== 'running') return;
    const hunters = state.cave.devourers.filter((item) => item.active).length;
    const danger = Math.max(0, Math.min(1, 1 - state.player.health / 220 + hunters * 0.12));
    const now = this.context.currentTime;
    this.droneGain.gain.setTargetAtTime(0.045 + danger * 0.075, now, 0.2);
    this.droneFilter.frequency.setTargetAtTime(260 + danger * 650, now, 0.25);
    this.oscillators[0].frequency.setTargetAtTime(52 - danger * 7, now, 0.4);
    this.oscillators[1].frequency.setTargetAtTime(78 + danger * 10, now, 0.4);
  }

  handleEvents(events) {
    if (!this.context || this.context.state !== 'running') return;
    for (const event of events) {
      if (event.type === 'lumen') this.note(event);
      else if (event.type === 'dash') this.blip(310, 0.14, 'triangle', 0.09);
      else if (event.type === 'wallBurn') this.noise(0.16, 700, 0.09);
      else if (event.type === 'devourer' || event.type === 'devourerWake') this.blip(88, 0.28, 'sawtooth', 0.1);
      else if (event.type === 'merge') this.chord([220, 277.18, 329.63], 0.55, 0.11);
      else if (event.type === 'cavern') this.chord([261.63, 392, 523.25], 0.35, 0.08);
      else if (event.type === 'win') this.chord([329.63, 415.3, 493.88, 659.25], 1.1, 0.1);
      else if (event.type === 'out') this.noise(0.7, 260, 0.12);
    }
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
