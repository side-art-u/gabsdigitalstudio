export type BeachDuckMode = 'none' | 'gentle' | 'deep';

export interface BeachAudioState {
  enabled: boolean;
  unlocked: boolean;
  duckMode: BeachDuckMode;
}

type StateListener = (state: BeachAudioState) => void;

const STORAGE_KEY = 'gabs_studio_beach_audio';

const AMBIENT_LEVEL = 0.28;
const DUCK_GENTLE_LEVEL = 0.14;
const DUCK_DEEP_LEVEL = 0.04;

function readInitialEnabled(): boolean {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === '0') return false;
    if (saved === '1') return true;
  } catch {
    // Ignore storage access errors in restricted iframes/privacy modes
  }
  return true;
}

function saveEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // Ignore storage access errors
  }
}

function createNoiseBuffer(
  ctx: AudioContext,
  durationSeconds: number,
  kind: 'pink' | 'brown'
): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSeconds));
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  const fadeSamples = Math.min(Math.floor(ctx.sampleRate * 0.15), Math.floor(length / 4));

  for (let ch = 0; ch < 2; ch++) {
    const out = buffer.getChannelData(ch);

    if (kind === 'pink') {
      // Paul Kellet's refined pink-noise filter
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      let b3 = 0;
      let b4 = 0;
      let b5 = 0;
      let b6 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        const sample = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.055;
        b6 = white * 0.115926;
        out[i] = Math.max(-0.95, Math.min(0.95, sample));
      }
    } else {
      // Warm leaky brownian noise for deep distant surf body
      let lastOut = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        lastOut = (lastOut + 0.022 * white) / 1.022;
        out[i] = Math.max(-0.95, Math.min(0.95, lastOut * 2.4));
      }
    }

    // Equal-power crossfade between tail and head for seamless looping
    if (fadeSamples > 0) {
      for (let i = 0; i < fadeSamples; i++) {
        const t = i / fadeSamples;
        const headGain = Math.sin(t * Math.PI * 0.5);
        const tailGain = Math.cos(t * Math.PI * 0.5);
        const tailIdx = length - fadeSamples + i;
        const blended = out[i] * headGain + out[tailIdx] * tailGain;
        out[i] = blended;
        out[tailIdx] = blended;
      }
    }
  }

  return buffer;
}

export class BeachAudioController {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sources: AudioScheduledSourceNode[] = [];
  private listeners = new Set<StateListener>();
  private state: BeachAudioState = {
    enabled: readInitialEnabled(),
    unlocked: false,
    duckMode: 'none'
  };
  private isTabHidden = false;
  private isDisposed = false;
  private gestureCleanup: (() => void) | null = null;

  getState(): BeachAudioState {
    return { ...this.state };
  }

  subscribe(listener: StateListener): () => void {
    this.listeners.add(listener);
    listener(this.getState());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const snap = this.getState();
    this.listeners.forEach((fn) => fn(snap));
  }

  private getTargetGain(): number {
    if (!this.state.enabled || !this.state.unlocked || this.isTabHidden) {
      return 0;
    }
    if (this.state.duckMode === 'deep') return DUCK_DEEP_LEVEL;
    if (this.state.duckMode === 'gentle') return DUCK_GENTLE_LEVEL;
    return AMBIENT_LEVEL;
  }

  private syncMasterGain(timeConstantSec: number): void {
    if (!this.ctx || !this.masterGain || this.isDisposed) return;
    const now = this.ctx.currentTime;
    const target = this.getTargetGain();
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(target, now, timeConstantSec);
  }

  private ensureAudioGraph(): boolean {
    if (this.isDisposed) return false;
    if (this.ctx && this.masterGain) return true;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return false;

    try {
      const ctx = new AudioCtx();
      const masterGain = ctx.createGain();
      masterGain.gain.value = 0;

      const rumbleGuard = ctx.createBiquadFilter();
      rumbleGuard.type = 'highpass';
      rumbleGuard.frequency.value = 38;

      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -16;
      limiter.knee.value = 18;
      limiter.ratio.value = 3;
      limiter.attack.value = 0.02;
      limiter.release.value = 0.25;

      rumbleGuard.connect(limiter);
      limiter.connect(masterGain);
      masterGain.connect(ctx.destination);

      const pinkBuf = createNoiseBuffer(ctx, 7.5, 'pink');
      const brownBuf = createNoiseBuffer(ctx, 8.0, 'brown');

      // --- Layer 1: Primary Slow Ocean Wave Swell (~10.8s cadence) ---
      const wave1Src = ctx.createBufferSource();
      wave1Src.buffer = pinkBuf;
      wave1Src.loop = true;

      const wave1Filter = ctx.createBiquadFilter();
      wave1Filter.type = 'lowpass';
      wave1Filter.frequency.value = 240;
      wave1Filter.Q.value = 0.7;

      const wave1Gain = ctx.createGain();
      wave1Gain.gain.value = 0.34;

      const wave1Lfo = ctx.createOscillator();
      wave1Lfo.type = 'sine';
      wave1Lfo.frequency.value = 0.092;

      const wave1FilterDepth = ctx.createGain();
      wave1FilterDepth.gain.value = 240;

      const wave1AmpDepth = ctx.createGain();
      wave1AmpDepth.gain.value = 0.22;

      wave1Lfo.connect(wave1FilterDepth);
      wave1FilterDepth.connect(wave1Filter.frequency);
      wave1Lfo.connect(wave1AmpDepth);
      wave1AmpDepth.connect(wave1Gain.gain);

      wave1Src.connect(wave1Filter);
      wave1Filter.connect(wave1Gain);
      wave1Gain.connect(rumbleGuard);

      // --- Layer 2: Secondary Offset Foam / Undertow (~16.4s cadence) ---
      const wave2Src = ctx.createBufferSource();
      wave2Src.buffer = pinkBuf;
      wave2Src.loop = true;
      wave2Src.loopStart = 2.1;

      const wave2Filter = ctx.createBiquadFilter();
      wave2Filter.type = 'bandpass';
      wave2Filter.frequency.value = 360;
      wave2Filter.Q.value = 0.55;

      const wave2Gain = ctx.createGain();
      wave2Gain.gain.value = 0.16;

      const wave2Lfo = ctx.createOscillator();
      wave2Lfo.type = 'sine';
      wave2Lfo.frequency.value = 0.061;

      const wave2FilterDepth = ctx.createGain();
      wave2FilterDepth.gain.value = 140;

      const wave2AmpDepth = ctx.createGain();
      wave2AmpDepth.gain.value = 0.11;

      wave2Lfo.connect(wave2FilterDepth);
      wave2FilterDepth.connect(wave2Filter.frequency);
      wave2Lfo.connect(wave2AmpDepth);
      wave2AmpDepth.connect(wave2Gain.gain);

      wave2Src.connect(wave2Filter);
      wave2Filter.connect(wave2Gain);
      wave2Gain.connect(rumbleGuard);

      // --- Layer 3: Gentle Coastal Breeze ---
      const breezeSrc = ctx.createBufferSource();
      breezeSrc.buffer = pinkBuf;
      breezeSrc.loop = true;
      breezeSrc.loopStart = 4.2;

      const breezeBand = ctx.createBiquadFilter();
      breezeBand.type = 'bandpass';
      breezeBand.frequency.value = 580;
      breezeBand.Q.value = 0.45;

      const breezeSoften = ctx.createBiquadFilter();
      breezeSoften.type = 'lowpass';
      breezeSoften.frequency.value = 1250;

      const breezeGain = ctx.createGain();
      breezeGain.gain.value = 0.095;

      const breezeLfo = ctx.createOscillator();
      breezeLfo.type = 'sine';
      breezeLfo.frequency.value = 0.043;

      const breezeAmpDepth = ctx.createGain();
      breezeAmpDepth.gain.value = 0.045;

      breezeLfo.connect(breezeAmpDepth);
      breezeAmpDepth.connect(breezeGain.gain);

      breezeSrc.connect(breezeBand);
      breezeBand.connect(breezeSoften);
      breezeSoften.connect(breezeGain);
      breezeGain.connect(rumbleGuard);

      // --- Layer 4: Distant Surf Sub-Warmth ---
      const deepSrc = ctx.createBufferSource();
      deepSrc.buffer = brownBuf;
      deepSrc.loop = true;

      const deepLowpass = ctx.createBiquadFilter();
      deepLowpass.type = 'lowpass';
      deepLowpass.frequency.value = 120;

      const deepGain = ctx.createGain();
      deepGain.gain.value = 0.16;

      deepSrc.connect(deepLowpass);
      deepLowpass.connect(deepGain);
      deepGain.connect(rumbleGuard);

      wave1Src.start();
      wave2Src.start();
      breezeSrc.start();
      deepSrc.start();
      wave1Lfo.start();
      wave2Lfo.start();
      breezeLfo.start();

      this.ctx = ctx;
      this.masterGain = masterGain;
      this.sources = [wave1Src, wave2Src, breezeSrc, deepSrc, wave1Lfo, wave2Lfo, breezeLfo];
      return true;
    } catch {
      return false;
    }
  }

  private unlockAndStart(fadeConstantSec = 0.65): void {
    if (this.isDisposed) return;
    if (!this.ensureAudioGraph() || !this.ctx) return;

    this.state.unlocked = true;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    this.syncMasterGain(fadeConstantSec);
    this.emit();
  }

  armOnFirstGesture(toggleControlEl?: HTMLElement | null): void {
    if (this.gestureCleanup || this.isDisposed) return;

    const handleGesture = (ev: Event): void => {
      const target = ev.target as Node | null;
      if (toggleControlEl && target && toggleControlEl.contains(target)) {
        // Let the beach toggle button click handler decide without a double-toggle blip.
        return;
      }
      this.disarmGestureListeners();
      if (this.state.enabled) {
        this.unlockAndStart(0.7);
      } else {
        this.state.unlocked = true;
        this.emit();
      }
    };

    const opts: AddEventListenerOptions = { capture: true, passive: true };
    window.addEventListener('pointerdown', handleGesture, opts);
    window.addEventListener('keydown', handleGesture, opts);

    this.gestureCleanup = () => {
      window.removeEventListener('pointerdown', handleGesture, opts);
      window.removeEventListener('keydown', handleGesture, opts);
      this.gestureCleanup = null;
    };
  }

  private disarmGestureListeners(): void {
    if (this.gestureCleanup) {
      this.gestureCleanup();
    }
  }

  toggle(): void {
    if (this.isDisposed) return;
    this.disarmGestureListeners();
    this.state.enabled = !this.state.enabled;
    saveEnabled(this.state.enabled);

    if (this.state.enabled) {
      this.unlockAndStart(0.35);
    } else {
      this.state.unlocked = true;
      this.syncMasterGain(0.18);
      this.emit();
    }
  }

  setDuckMode(duckMode: BeachDuckMode): void {
    if (this.state.duckMode === duckMode) return;
    this.state.duckMode = duckMode;
    this.syncMasterGain(0.35);
    this.emit();
  }

  setTabHidden(hidden: boolean): void {
    if (this.isTabHidden === hidden) return;
    this.isTabHidden = hidden;
    if (!this.ctx) return;
    if (!hidden && this.state.enabled && this.state.unlocked && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    this.syncMasterGain(hidden ? 0.15 : 0.45);
  }

  dispose(): void {
    if (this.isDisposed) return;
    this.isDisposed = true;
    this.disarmGestureListeners();
    this.listeners.clear();
    this.sources.forEach((src) => {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // Ignore already-stopped nodes
      }
    });
    this.sources = [];
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.masterGain = null;
  }
}
