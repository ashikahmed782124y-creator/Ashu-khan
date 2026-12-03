export class ProceduralAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineSubOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private horrorDroneOsc: OscillatorNode | null = null;
  private horrorGain: GainNode | null = null;
  private muted = false;
  private initialized = false;
  private lastHeartbeatAt = 0;

  public unlock() {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.32;
      this.masterGain.connect(this.ctx.destination);

      // BMW Inline-6 procedural engine synth
      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 180;
      this.engineFilter.Q.value = 2.5;

      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0.0;

      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 55;

      this.engineSubOsc = this.ctx.createOscillator();
      this.engineSubOsc.type = 'triangle';
      this.engineSubOsc.frequency.value = 27.5;

      this.engineOsc.connect(this.engineFilter);
      this.engineSubOsc.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.masterGain);

      this.engineOsc.start();
      this.engineSubOsc.start();

      // Horror ambient drone
      this.horrorGain = this.ctx.createGain();
      this.horrorGain.gain.value = 0;

      const horrorFilter = this.ctx.createBiquadFilter();
      horrorFilter.type = 'lowpass';
      horrorFilter.frequency.value = 210;

      this.horrorDroneOsc = this.ctx.createOscillator();
      this.horrorDroneOsc.type = 'sawtooth';
      this.horrorDroneOsc.frequency.value = 46;

      this.horrorDroneOsc.connect(horrorFilter);
      horrorFilter.connect(this.horrorGain);
      this.horrorGain.connect(this.masterGain);
      this.horrorDroneOsc.start();

      this.initialized = true;
    } catch {
      // AudioContext blocked or unavailable
    }
  }

  public setMuted(mute: boolean) {
    this.muted = mute;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(mute ? 0 : 0.32, this.ctx.currentTime, 0.05);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public update(speedKmh: number, inCar: boolean, throttle: boolean, horrorMode: boolean, nearestGhostDist: number | null) {
    if (!this.initialized || !this.ctx || !this.engineGain || !this.engineOsc || !this.engineSubOsc || !this.engineFilter || !this.horrorGain) {
      return;
    }

    const now = this.ctx.currentTime;
    if (inCar) {
      const normalized = Math.min(Math.abs(speedKmh) / 180, 1);
      const gearMod = ((Math.abs(speedKmh) % 45) / 45) * 0.45;
      const baseFreq = 48 + normalized * 115 + gearMod * 36 + (throttle ? 14 : 0);
      this.engineOsc.frequency.setTargetAtTime(baseFreq, now, 0.08);
      this.engineSubOsc.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.08);
      this.engineFilter.frequency.setTargetAtTime(160 + normalized * 640 + (throttle ? 150 : 0), now, 0.08);
      this.engineGain.gain.setTargetAtTime(0.16 + normalized * 0.14, now, 0.1);
    } else {
      this.engineGain.gain.setTargetAtTime(0.0, now, 0.12);
    }

    if (horrorMode) {
      const proximity = nearestGhostDist !== null ? Math.max(0, 1 - nearestGhostDist / 65) : 0;
      this.horrorGain.gain.setTargetAtTime(0.06 + proximity * 0.14, now, 0.2);

      if (nearestGhostDist !== null && nearestGhostDist < 32) {
        const intervalMs = 340 + nearestGhostDist * 18;
        const perfNow = performance.now();
        if (perfNow - this.lastHeartbeatAt > intervalMs) {
          this.lastHeartbeatAt = perfNow;
          this.playHeartbeat(0.18 + proximity * 0.25);
        }
      }
    } else {
      this.horrorGain.gain.setTargetAtTime(0.0, now, 0.2);
    }
  }

  public playHorn() {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;

    [392, 493.88].forEach((freq) => {
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'sawtooth';
      osc.frequency.value = freq;

      const filter = this.ctx!.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1150;

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.14, now + 0.02);
      gain.gain.setValueAtTime(0.14, now + 0.24);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(now);
      osc.stop(now + 0.36);
    });
  }

  public playHorrorHit() {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.45);

    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.5);
  }

  private playHeartbeat(volume: number) {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(64, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.14);

    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  public dispose() {
    try {
      this.engineOsc?.stop();
      this.engineSubOsc?.stop();
      this.horrorDroneOsc?.stop();
      this.ctx?.close();
    } catch {
      // Ignore cleanup errors
    }
    this.initialized = false;
  }
}
