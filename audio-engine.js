(() => {
  if (window.LiveAudioEngine) return;

  const DEFAULT_SETTINGS = Object.freeze({
    enabled: false,
    distance: 0.50, // 0.0 (front) - 1.0 (back)
    reverb: 0.40,   // 0.0 - 1.0 (subtle, clean gymnasium tail)
    width: 0.85,    // 0.0 - 1.0 (wide enveloping space)
    bass: 0.48,     // 0.0 - 1.0 (-2 dB to +8 dB)
    volume: 0.95,   // 0.2 - 1.4
  });

  const STORAGE_KEY = "liveAudioSettings";

  function clamp(value, min, max, fallback) {
    const num = Number(value);
    if (!Number.isFinite(num)) return fallback;
    return Math.min(max, Math.max(min, num));
  }

  function normalizeSettings(raw = {}) {
    return {
      enabled: Boolean(raw.enabled),
      distance: clamp(raw.distance, 0, 1, DEFAULT_SETTINGS.distance),
      reverb: clamp(raw.reverb, 0, 1, DEFAULT_SETTINGS.reverb),
      width: clamp(raw.width, 0, 1, DEFAULT_SETTINGS.width),
      bass: clamp(raw.bass, 0, 1, DEFAULT_SETTINGS.bass),
      volume: clamp(raw.volume, 0.2, 1.4, DEFAULT_SETTINGS.volume),
    };
  }

  // Deterministic PRNG so the venue impulse response sounds consistent across sessions.
  function createRng(seed) {
    let state = seed >>> 0;
    return () => {
      state += 0x6d2b79f5;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function createWarmthCurve(amount = 1.6, samples = 2048) {
    const curve = new Float32Array(samples);
    const norm = Math.tanh(amount);
    for (let i = 0; i < samples; i++) {
      const x = (i / (samples - 1)) * 2 - 1;
      curve[i] = Math.tanh(x * amount) / norm;
    }
    return curve;
  }

  // Generates a smooth, hiss-free stereo IR modeled after a gymnasium without white-noise wash.
  function createGymnasiumIR(ctx) {
    const sampleRate = ctx.sampleRate;
    const durationSec = 2.45;
    const length = Math.floor(sampleRate * durationSec);
    const buffer = ctx.createBuffer(2, length, sampleRate);
    const left = buffer.getChannelData(0);
    const right = buffer.getChannelData(1);

    const rngL = createRng(0x1a7e2026);
    const rngR = createRng(0x9b3c41f7);

    // Distinct yet smooth wall/ceiling reflections for crisp gymnasium size cues.
    const earlyReflections = [
      { ms: 26, ampL: 0.40, ampR: 0.16 },
      { ms: 36, ampL: 0.15, ampR: 0.38 },
      { ms: 50, ampL: 0.32, ampR: 0.20 },
      { ms: 64, ampL: 0.18, ampR: 0.31 },
      { ms: 82, ampL: 0.25, ampR: 0.14 },
      { ms: 104, ampL: 0.14, ampR: 0.22 },
      { ms: 126, ampL: 0.18, ampR: 0.12 },
    ];

    for (const tap of earlyReflections) {
      const idx = Math.floor((tap.ms / 1000) * sampleRate);
      if (idx >= 0 && idx < length) {
        // Soft rounded pulse (no sharp white-noise burst).
        const pulseLen = Math.max(8, Math.floor(sampleRate * 0.004));
        for (let s = 0; s < pulseLen && idx + s < length; s++) {
          const win = Math.sin((Math.PI * (s + 0.5)) / pulseLen);
          const sign = s % 2 === 0 ? 1 : -0.45;
          left[idx + s] += tap.ampL * win * 0.32 * (s === 0 ? 1 : sign * 0.5);
          right[idx + s] += tap.ampR * win * 0.32 * (s === 0 ? 1 : sign * 0.5);
        }
      }
    }

    // Tighter, smooth late tail filtered with a 2-pole lowpass to remove white-noise fizz.
    const tailStart = Math.floor(0.030 * sampleRate);
    const decayTime = 1.95;
    let lp1L = 0;
    let lp2L = 0;
    let lp1R = 0;
    let lp2R = 0;
    let energy = 0;

    for (let i = tailStart; i < length; i++) {
      const t = (i - tailStart) / sampleRate;
      const fadeIn = Math.min(1, t / 0.065);
      const decay = Math.exp((-4.6 * t) / decayTime);
      const env = fadeIn * decay;

      // Strong progressive 2-pole damping keeps the tail silky and noise-free.
      const progress = i / length;
      const lpCoeff = 0.58 + progress * 0.26;

      const whiteL = rngL() * 2 - 1;
      const whiteR = rngR() * 2 - 1;

      lp1L = lp1L * lpCoeff + whiteL * (1 - lpCoeff);
      lp2L = lp2L * lpCoeff + lp1L * (1 - lpCoeff);

      lp1R = lp1R * lpCoeff + whiteR * (1 - lpCoeff);
      lp2R = lp2R * lpCoeff + lp1R * (1 - lpCoeff);

      left[i] += lp2L * env * 0.85;
      right[i] += lp2R * env * 0.85;
      energy += left[i] * left[i] + right[i] * right[i];
    }

    // Normalize IR so wet gain stays consistent across 44.1kHz and 48kHz.
    const rms = Math.sqrt(energy / (length * 2));
    const targetRms = 0.062;
    if (rms > 0) {
      const scale = targetRms / rms;
      for (let i = 0; i < length; i++) {
        left[i] *= scale;
        right[i] *= scale;
      }
    }

    return buffer;
  }

  class VideoLiveProcessor {
    constructor(video, initialSettings) {
      this.video = video;
      this.settings = normalizeSettings(initialSettings);
      this.ctx = null;
      this.nodes = null;
      this.isAttached = false;
      this.isDisposed = false;
      this.onStateError = null;
    }

    ensureGraph() {
      if (this.isAttached || this.isDisposed) return true;

      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) {
        this.onStateError?.("Web Audio API がこのブラウザで利用できません");
        return false;
      }

      try {
        const ctx = new AudioCtx();
        const source = ctx.createMediaElementSource(this.video);

        // Clean bypass path for smooth zero-click toggling.
        const dryGain = ctx.createGain();
        dryGain.gain.value = 1;

        // Wet master path (crossfaded against dryGain).
        const wetMaster = ctx.createGain();
        wetMaster.gain.value = 0;

        // Input trim tuned for full PA density (protected by output limiter).
        const preTrim = ctx.createGain();
        preTrim.gain.value = 0.92;

        // Balanced EQ chain: sharp impact & punch without lifting perceived tonal height.
        const subHPF = ctx.createBiquadFilter();
        subHPF.type = "highpass";
        subHPF.frequency.value = 45;
        subHPF.Q.value = 0.707;

        const lowShelf = ctx.createBiquadFilter();
        lowShelf.type = "lowshelf";
        lowShelf.frequency.value = 115;

        const bodyPunch = ctx.createBiquadFilter();
        bodyPunch.type = "peaking";
        bodyPunch.frequency.value = 180;
        bodyPunch.Q.value = 0.95;
        bodyPunch.gain.value = 1.0;

        const lowMidDip = ctx.createBiquadFilter();
        lowMidDip.type = "peaking";
        lowMidDip.frequency.value = 310;
        lowMidDip.Q.value = 1.0;
        lowMidDip.gain.value = -1.2;

        const presencePeak = ctx.createBiquadFilter();
        presencePeak.type = "peaking";
        presencePeak.frequency.value = 3000;
        presencePeak.Q.value = 0.85;
        presencePeak.gain.value = 1.6;

        const highShelf = ctx.createBiquadFilter();
        highShelf.type = "highshelf";
        highShelf.frequency.value = 7200;
        highShelf.gain.value = 0.0;

        const airRollOff = ctx.createBiquadFilter();
        airRollOff.type = "lowpass";
        airRollOff.frequency.value = 15000;
        airRollOff.Q.value = 0.55;

        // Moderate PA saturation adds grit & density while preserving tonal balance.
        const warmth = ctx.createWaveShaper();
        warmth.curve = createWarmthCurve(1.48);
        warmth.oversample = "2x";

        // Slower attack lets drum/guitar transients snap sharply before compressing.
        const compressor = ctx.createDynamicsCompressor();
        compressor.threshold.value = -20;
        compressor.knee.value = 14;
        compressor.ratio.value = 3.4;
        compressor.attack.value = 0.036;
        compressor.release.value = 0.11;

        const makeupGain = ctx.createGain();
        makeupGain.gain.value = 1.40;

        // Output brickwall limiter prevents clipping while preserving punch.
        const masterLimiter = ctx.createDynamicsCompressor();
        masterLimiter.threshold.value = -1.5;
        masterLimiter.knee.value = 0;
        masterLimiter.ratio.value = 20;
        masterLimiter.attack.value = 0.003;
        masterLimiter.release.value = 0.09;

        // Focused distant stage direct path (kept crisp, not muffled).
        const directBus = ctx.createGain();
        directBus.gain.value = 0.81;

        const distanceLPF = ctx.createBiquadFilter();
        distanceLPF.type = "lowpass";
        distanceLPF.frequency.value = 10500;
        distanceLPF.Q.value = 0.55;

        // Narrow direct stereo slightly so it feels forward like a stage across the gym floor.
        const directSplitter = ctx.createChannelSplitter(2);
        const directMerger = ctx.createChannelMerger(2);
        const dMidL = ctx.createGain();
        dMidL.gain.value = 0.5;
        const dMidR = ctx.createGain();
        dMidR.gain.value = 0.5;
        const dMidSum = ctx.createGain();
        const dSideL = ctx.createGain();
        dSideL.gain.value = 0.5;
        const dSideR = ctx.createGain();
        dSideR.gain.value = -0.5;
        const dSideGain = ctx.createGain();
        dSideGain.gain.value = 0.54;
        const dSideInvert = ctx.createGain();
        dSideInvert.gain.value = -1;

        // Clean, hiss-free gymnasium reverb send path.
        const reverbSendHPF = ctx.createBiquadFilter();
        reverbSendHPF.type = "highpass";
        reverbSendHPF.frequency.value = 260;
        reverbSendHPF.Q.value = 0.707;

        const reverbPreDelay = ctx.createDelay(0.2);
        reverbPreDelay.delayTime.value = 0.030;

        const convolver = ctx.createConvolver();
        convolver.buffer = createGymnasiumIR(ctx);

        // Aggressive high-cut on reverb return eliminates white-noise wash completely.
        const reverbReturnLPF = ctx.createBiquadFilter();
        reverbReturnLPF.type = "lowpass";
        reverbReturnLPF.frequency.value = 2800;
        reverbReturnLPF.Q.value = 0.7;

        const reverbWet = ctx.createGain();

        // Phase-safe Mid/Side stereo widener applied to the clean gym reverb.
        const splitter = ctx.createChannelSplitter(2);
        const merger = ctx.createChannelMerger(2);

        const midFromL = ctx.createGain();
        midFromL.gain.value = 0.5;
        const midFromR = ctx.createGain();
        midFromR.gain.value = 0.5;
        const midSum = ctx.createGain();
        midSum.gain.value = 1;

        const sideFromL = ctx.createGain();
        sideFromL.gain.value = 0.5;
        const sideFromR = ctx.createGain();
        sideFromR.gain.value = -0.5;
        const sideGain = ctx.createGain();
        const sideInvert = ctx.createGain();
        sideInvert.gain.value = -1;

        // Dry routing.
        source.connect(dryGain);
        dryGain.connect(ctx.destination);

        // Processed routing.
        source.connect(preTrim);
        preTrim.connect(subHPF);
        subHPF.connect(lowShelf);
        lowShelf.connect(bodyPunch);
        bodyPunch.connect(lowMidDip);
        lowMidDip.connect(presencePeak);
        presencePeak.connect(highShelf);
        highShelf.connect(airRollOff);
        airRollOff.connect(warmth);
        warmth.connect(compressor);
        compressor.connect(makeupGain);

        // Direct distant stage path (crisp & focused).
        makeupGain.connect(directBus);
        directBus.connect(distanceLPF);
        distanceLPF.connect(directSplitter);

        directSplitter.connect(dMidL, 0);
        directSplitter.connect(dMidR, 1);
        dMidL.connect(dMidSum);
        dMidR.connect(dMidSum);

        directSplitter.connect(dSideL, 0);
        directSplitter.connect(dSideR, 1);
        dSideL.connect(dSideGain);
        dSideR.connect(dSideGain);

        dMidSum.connect(directMerger, 0, 0);
        dMidSum.connect(directMerger, 0, 1);
        dSideGain.connect(directMerger, 0, 0);
        dSideGain.connect(dSideInvert);
        dSideInvert.connect(directMerger, 0, 1);
        directMerger.connect(wetMaster);

        // Wide enveloping gymnasium reverb path.
        makeupGain.connect(reverbSendHPF);
        reverbSendHPF.connect(reverbPreDelay);
        reverbPreDelay.connect(convolver);
        convolver.connect(reverbReturnLPF);
        reverbReturnLPF.connect(splitter);

        splitter.connect(midFromL, 0);
        splitter.connect(midFromR, 1);
        midFromL.connect(midSum);
        midFromR.connect(midSum);

        splitter.connect(sideFromL, 0);
        splitter.connect(sideFromR, 1);
        sideFromL.connect(sideGain);
        sideFromR.connect(sideGain);

        // Out L = M + k*S, Out R = M - k*S
        midSum.connect(merger, 0, 0);
        midSum.connect(merger, 0, 1);
        sideGain.connect(merger, 0, 0);
        sideGain.connect(sideInvert);
        sideInvert.connect(merger, 0, 1);

        merger.connect(reverbWet);
        reverbWet.connect(wetMaster);
        wetMaster.connect(masterLimiter);
        masterLimiter.connect(ctx.destination);

        this.ctx = ctx;
        this.nodes = {
          dryGain,
          wetMaster,
          lowShelf,
          reverbWet,
          directBus,
          distanceLPF,
          dSideGain,
          reverbPreDelay,
          sideGain,
        };
        this.isAttached = true;

        this.applySettings(this.settings, true);
        return true;
      } catch (err) {
        console.warn("[Live Audio] AudioContext attach failed:", err);
        this.onStateError?.("音声エンジンへの接続に失敗しました");
        return false;
      }
    }

    async resumeIfNeeded() {
      if (this.ctx && this.ctx.state === "suspended") {
        try {
          await this.ctx.resume();
        } catch (err) {
          console.warn("[Live Audio] AudioContext resume failed:", err);
        }
      }
    }

    applySettings(nextSettings, immediate = false) {
      this.settings = normalizeSettings(nextSettings);

      if (this.settings.enabled && !this.isAttached) {
        if (!this.ensureGraph()) return;
      }

      if (!this.isAttached || !this.ctx || !this.nodes) return;

      const now = this.ctx.currentTime;
      const tau = immediate ? 0.005 : 0.04;
      const delayTau = immediate ? 0.005 : 0.085;

      const dist = this.settings.distance; // 0 (front) .. 1 (back)
      const directCutoff = 16000 * Math.pow(4600 / 16000, dist);
      const directStageWidth = 0.90 - dist * 0.62; // 0.90 (front wide) .. 0.28 (far centered)
      const directScale = 1.15 - dist * 0.58; // 1.15 .. 0.57
      const reverbDistScale = 0.55 + dist * 0.90; // 0.55 .. 1.45
      const preDelaySec = 0.042 - dist * 0.022; // 42ms (front) .. 20ms (near back wall)

      const bassDb = -2 + this.settings.bass * 10; // -2 dB .. +8 dB
      const sideFactor = 0.7 + this.settings.width * 1.45; // 0.7 .. 2.15 (enveloping gym width)
      const reverbLevel = this.settings.reverb * 0.68 * reverbDistScale;
      // Keep direct sound bold and punchy while scaling naturally with distance and reverb.
      const directLevel = (1.06 - this.settings.reverb * 0.18) * directScale;

      const dryTarget = this.settings.enabled ? 0 : 1;
      const wetTarget = this.settings.enabled ? this.settings.volume : 0;

      this.nodes.lowShelf.gain.setTargetAtTime(bassDb, now, tau);
      this.nodes.distanceLPF.frequency.setTargetAtTime(directCutoff, now, tau);
      this.nodes.dSideGain.gain.setTargetAtTime(directStageWidth, now, tau);
      this.nodes.reverbPreDelay.delayTime.setTargetAtTime(preDelaySec, now, delayTau);
      this.nodes.sideGain.gain.setTargetAtTime(sideFactor, now, tau);
      this.nodes.reverbWet.gain.setTargetAtTime(reverbLevel, now, tau);
      this.nodes.directBus.gain.setTargetAtTime(directLevel, now, tau);

      this.nodes.dryGain.gain.setTargetAtTime(dryTarget, now, tau);
      this.nodes.wetMaster.gain.setTargetAtTime(wetTarget, now, tau);

      if (this.settings.enabled) {
        this.resumeIfNeeded();
      }
    }

    dispose() {
      this.isDisposed = true;
      if (this.ctx) {
        this.ctx.close().catch(() => {});
        this.ctx = null;
      }
      this.nodes = null;
      this.isAttached = false;
    }
  }

  window.LiveAudioEngine = {
    DEFAULT_SETTINGS,
    STORAGE_KEY,
    normalizeSettings,
    VideoLiveProcessor,
  };
})();
