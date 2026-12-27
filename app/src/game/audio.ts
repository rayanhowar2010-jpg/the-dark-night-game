const MUTE_KEY = 'game.muted';

function readMuted(): boolean {
  try { return localStorage.getItem(MUTE_KEY) === '1'; } catch { return false; }
}
function writeMuted(v: boolean): void {
  try { localStorage.setItem(MUTE_KEY, v ? '1' : '0'); } catch { /* ignore */ }
}

// Hijaz maqam on D — characteristic Andalusian / Moroccan melodic color
const HIJAZ = [293.66, 311.13, 369.99, 392.0, 440.0, 466.16, 554.37, 587.33];

export class MoroccanAudio {
  muted = readMuted();
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineSub: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private timer: number | null = null;
  private step = 0;
  private nextNoteTime = 0;
  private musicActive = false;
  private raceIntensity = 0;
  private disposed = false;

  private readonly unlock = () => {
    this.ensure();
  };

  constructor() {
    window.addEventListener('pointerdown', this.unlock);
    window.addEventListener('keydown', this.unlock);
  }

  private ensure(): AudioContext {
    if (!this.ctx) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new Ctx();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.62;
      this.master.connect(this.ctx.destination);
      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 0.26;
      this.musicGain.connect(this.master);

      this.noiseBuf = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
      const data = this.noiseBuf.getChannelData(0);
      let seed = 1234567;
      for (let i = 0; i < data.length; i++) {
        seed = (seed * 16807) % 2147483647;
        data[i] = (seed / 1073741823.5) - 1;
      }

      // Engine drone (gated by gain; updated per frame)
      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 48;
      this.engineSub = this.ctx.createOscillator();
      this.engineSub.type = 'triangle';
      this.engineSub.frequency.value = 24;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 240;
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;
      this.engineOsc.connect(filter);
      this.engineSub.connect(filter);
      filter.connect(this.engineGain).connect(this.master);
      this.engineOsc.start();
      this.engineSub.start();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  unlockAudio(): void {
    this.ensure();
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    writeMuted(this.muted);
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.62, this.ctx.currentTime, 0.04);
    return this.muted;
  }

  setRaceIntensity(v: number): void { this.raceIntensity = v; }

  updateEngine(inCar: boolean, speed: number, boosting: boolean, active: boolean): void {
    if (!this.ctx || !this.engineGain || !this.engineOsc || !this.engineSub) return;
    const t = this.ctx.currentTime;
    const targetGain = active && inCar && !this.muted ? 0.055 + Math.min(0.05, Math.abs(speed) * 0.001) : 0;
    this.engineGain.gain.setTargetAtTime(targetGain, t, 0.08);
    const baseFreq = 42 + Math.abs(speed) * 3.1 + (boosting ? 34 : 0);
    this.engineOsc.frequency.setTargetAtTime(baseFreq, t, 0.06);
    this.engineSub.frequency.setTargetAtTime(baseFreq * 0.5, t, 0.06);
  }

  startMusic(): void {
    this.ensure();
    if (this.musicActive || this.disposed) return;
    this.musicActive = true;
    this.nextNoteTime = this.ctx!.currentTime + 0.08;
    this.timer = window.setInterval(() => this.scheduleMusic(), 90);
  }

  stopMusic(): void {
    this.musicActive = false;
    if (this.timer !== null) { clearInterval(this.timer); this.timer = null; }
  }

  private scheduleMusic(): void {
    if (!this.ctx || !this.musicActive || this.muted) return;
    const stepDur = 60 / (this.raceIntensity > 0.5 ? 118 : 96) / 2;
    while (this.nextNoteTime < this.ctx.currentTime + 0.22) {
      this.playMusicStep(this.step, this.nextNoteTime, stepDur);
      this.nextNoteTime += stepDur;
      this.step = (this.step + 1) % 32;
    }
  }

  private playMusicStep(step: number, t: number, dur: number): void {
    if (!this.ctx || !this.musicGain) return;
    // Maqam Hijaz melodic phrase (notes chosen musically from D Hijaz)
    const melody = [0, -1, 2, 1, 0, -1, 1, 2, 3, -1, 2, 1, 0, 1, -1, -1, 4, -1, 3, 2, 1, 2, 0, -1, 2, 3, 4, 5, 4, 3, 2, 0];
    const note = melody[step];
    if (note >= 0 && (step % 2 === 0 || this.raceIntensity > 0.5 || step % 4 === 1)) {
      this.pluck(HIJAZ[note], t, dur * 1.8, 0.13, this.musicGain);
      if (step % 8 === 0) this.pluck(HIJAZ[0] / 2, t, dur * 3, 0.12, this.musicGain);
    }
    // Darbouka rhythm: DUM tek tek DUM tek (maghrebi 8/8 / mizan feel)
    const s16 = step % 8;
    if (s16 === 0 || s16 === 3 || s16 === 6) this.drum(t, s16 === 0 ? 115 : 95, 0.2);
    if (s16 === 2 || s16 === 5 || (this.raceIntensity > 0.5 && s16 === 7)) this.tek(t, 0.055);
  }

  private pluck(freq: number, t: number, dur: number, gainVal: number, dest: AudioNode): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t);
    const osc2 = this.ctx.createOscillator();
    osc2.type = 'sawtooth';
    osc2.frequency.setValueAtTime(freq * 2.003, t);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2600, t);
    filter.frequency.exponentialRampToValueAtTime(480, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gainVal, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    const g2 = this.ctx.createGain();
    g2.gain.value = 0.25;
    osc.connect(filter);
    osc2.connect(g2).connect(filter);
    filter.connect(g).connect(dest);
    osc.start(t); osc2.start(t);
    osc.stop(t + dur + 0.02); osc2.stop(t + dur + 0.02);
  }

  private drum(t: number, freq: number, gainVal: number): void {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq * 1.6, t);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.65, t + 0.11);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gainVal, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    osc.connect(g).connect(this.musicGain);
    osc.start(t); osc.stop(t + 0.18);
  }

  private tek(t: number, gainVal: number): void {
    if (!this.ctx || !this.musicGain || !this.noiseBuf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1800;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gainVal, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    src.connect(hp).connect(g).connect(this.musicGain);
    src.start(t); src.stop(t + 0.06);
  }

  tone(f0: number, f1: number, dur: number, type: OscillatorType = 'sine', vol = 0.2, delay = 0): void {
    if (this.disposed || this.muted) return;
    const ctx = this.ensure();
    if (!this.master) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g).connect(this.master);
    osc.start(t); osc.stop(t + dur + 0.02);
  }

  noiseBurst(dur: number, filterFreq: number, vol: number): void {
    if (this.disposed || this.muted) return;
    const ctx = this.ensure();
    if (!this.master || !this.noiseBuf) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = filterFreq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(); src.stop(ctx.currentTime + dur + 0.02);
  }

  sfx(kind: 'ui' | 'coin' | 'checkpoint' | 'win' | 'lose' | 'crash' | 'horn' | 'shutter' | 'start' | 'repair'): void {
    switch (kind) {
      case 'ui': this.tone(520, 660, 0.07, 'sine', 0.12); break;
      case 'coin':
        this.tone(880, 1174, 0.12, 'sine', 0.2);
        this.tone(1174, 1568, 0.18, 'sine', 0.18, 0.08);
        break;
      case 'checkpoint':
        this.tone(587.3, 587.3, 0.11, 'triangle', 0.22);
        this.tone(739.99, 739.99, 0.12, 'triangle', 0.22, 0.08);
        this.tone(880, 880, 0.22, 'triangle', 0.24, 0.16);
        break;
      case 'win':
        [293.66, 311.13, 369.99, 440, 587.33].forEach((f, i) => this.tone(f, f * 1.01, 0.38, 'triangle', 0.24, i * 0.11));
        this.tone(293.66, 293.66, 0.8, 'triangle', 0.2, 0.58);
        this.tone(440, 440, 0.8, 'triangle', 0.18, 0.58);
        break;
      case 'lose':
        this.tone(330, 240, 0.3, 'sawtooth', 0.16);
        this.tone(240, 146, 0.55, 'sawtooth', 0.16, 0.25);
        break;
      case 'crash':
        this.noiseBurst(0.28, 650, 0.35);
        this.tone(110, 38, 0.22, 'square', 0.2);
        break;
      case 'horn':
        this.tone(370, 370, 0.34, 'sawtooth', 0.14);
        this.tone(466, 466, 0.34, 'sawtooth', 0.11);
        break;
      case 'shutter':
        this.noiseBurst(0.06, 5200, 0.25);
        this.tone(1200, 900, 0.06, 'square', 0.1, 0.05);
        break;
      case 'start':
        this.tone(70, 160, 0.28, 'sawtooth', 0.12);
        break;
      case 'repair':
        this.tone(420, 840, 0.2, 'sine', 0.16);
        this.tone(630, 1260, 0.25, 'sine', 0.14, 0.12);
        break;
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    window.removeEventListener('pointerdown', this.unlock);
    window.removeEventListener('keydown', this.unlock);
    this.stopMusic();
    if (this.engineOsc) { try { this.engineOsc.stop(); } catch { /* */ } }
    if (this.engineSub) { try { this.engineSub.stop(); } catch { /* */ } }
    if (this.ctx && this.ctx.state !== 'closed') void this.ctx.close();
  }
}
