import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const { DEFAULT_SETTINGS } = require("../settings.js");
const {
  DISCONNECT_DELAY_MS,
  createRng,
  createWarmthCurve,
  computeAudioParams,
  createGymnasiumIR,
  clearIRCache,
  VideoLiveProcessor,
} = require("../audio-engine.js");

function createFakeAudioBuffer(channels, length, sampleRate) {
  const data = Array.from({ length: channels }, () => new Float32Array(length));
  return {
    numberOfChannels: channels,
    length,
    sampleRate,
    getChannelData: (ch) => data[ch],
  };
}

test("createRng is deterministic and bounded in [0, 1)", () => {
  const a = createRng(12345);
  const b = createRng(12345);
  for (let i = 0; i < 50; i++) {
    const va = a();
    const vb = b();
    assert.equal(va, vb);
    assert.ok(va >= 0 && va < 1);
  }
});

test("createWarmthCurve is monotonic, bounded, and NaN-free", () => {
  const curve = createWarmthCurve(1.48);
  assert.equal(curve.length, 2048);
  for (let i = 0; i < curve.length; i++) {
    assert.ok(Number.isFinite(curve[i]));
    assert.ok(curve[i] >= -1.0001 && curve[i] <= 1.0001);
    if (i > 0) {
      assert.ok(curve[i] >= curve[i - 1], "curve must be monotonically non-decreasing");
    }
  }
});

test("createGymnasiumIR produces finite normalized stereo buffers at 44.1kHz and 48kHz", () => {
  for (const sampleRate of [44100, 48000]) {
    const fakeCtx = {
      sampleRate,
      createBuffer: (ch, len, sr) => createFakeAudioBuffer(ch, len, sr),
    };
    const buf = createGymnasiumIR(fakeCtx);
    assert.equal(buf.numberOfChannels, 2);
    assert.equal(buf.length, Math.floor(sampleRate * 2.45));

    let energy = 0;
    for (let ch = 0; ch < 2; ch++) {
      const channel = buf.getChannelData(ch);
      for (let i = 0; i < channel.length; i++) {
        assert.ok(Number.isFinite(channel[i]));
        energy += channel[i] * channel[i];
      }
    }
    const rms = Math.sqrt(energy / (buf.length * 2));
    assert.ok(rms > 0.05 && rms < 0.08, `unexpected IR RMS at ${sampleRate}: ${rms}`);
  }
});

test("computeAudioParams stays finite and respects distance/enabled semantics", () => {
  const front = computeAudioParams({ ...DEFAULT_SETTINGS, enabled: true, distance: 0 });
  const back = computeAudioParams({ ...DEFAULT_SETTINGS, enabled: true, distance: 1 });
  assert.ok(front.directCutoff > back.directCutoff);
  assert.ok(front.directStageWidth > back.directStageWidth);
  assert.ok(front.preDelaySec > back.preDelaySec);
  assert.ok(front.reverbLevel < back.reverbLevel);
  assert.equal(front.dryTarget, 0);
  assert.equal(front.wetTarget, DEFAULT_SETTINGS.volume);

  const off = computeAudioParams({ ...DEFAULT_SETTINGS, enabled: false });
  assert.equal(off.dryTarget, 1);
  assert.equal(off.wetTarget, 0);
});

test("VideoLiveProcessor closes context and stops retrying after attach failure", () => {
  let ctorCalls = 0;
  let closeCalls = 0;
  const origAudioContext = globalThis.AudioContext;

  globalThis.AudioContext = class FailingAudioContext {
    constructor() {
      ctorCalls++;
    }
    createMediaElementSource() {
      throw new Error("Already connected");
    }
    close() {
      closeCalls++;
      return Promise.resolve();
    }
  };

  try {
    const proc = new VideoLiveProcessor({}, { ...DEFAULT_SETTINGS, enabled: true });
    let errorMessage = "";
    proc.onStateError = (msg) => {
      errorMessage = msg;
    };

    assert.equal(proc.ensureGraph(), false);
    assert.equal(proc.ensureGraph(), false); // Must not retry after failure
    assert.equal(ctorCalls, 1);
    assert.equal(closeCalls, 1);
    assert.ok(errorMessage.length > 0);
  } finally {
    globalThis.AudioContext = origAudioContext;
  }
});

function createWorkingFakeAudioContext() {
  const makeParam = (value = 0) => ({
    value,
    setTargetAtTime(v) {
      this.value = v;
    },
  });
  const connections = [];
  const makeNode = (type) => ({
    type,
    gain: makeParam(1),
    frequency: makeParam(1000),
    Q: makeParam(1),
    threshold: makeParam(0),
    knee: makeParam(0),
    ratio: makeParam(1),
    attack: makeParam(0),
    release: makeParam(0),
    delayTime: makeParam(0),
    curve: null,
    oversample: "none",
    buffer: null,
    connect(target) {
      connections.push([this, target]);
      return target;
    },
    disconnect(target) {
      const idx = connections.findIndex(([src, dst]) => src === this && dst === target);
      if (idx !== -1) connections.splice(idx, 1);
    },
  });
  return {
    sampleRate: 48000,
    currentTime: 0,
    state: "running",
    destination: makeNode("destination"),
    resumeCalls: 0,
    closeCalls: 0,
    connections,
    createBuffer: (ch, len, sr) => createFakeAudioBuffer(ch, len, sr),
    createMediaElementSource: () => makeNode("source"),
    createGain: () => makeNode("gain"),
    createBiquadFilter: () => makeNode("biquad"),
    createWaveShaper: () => makeNode("shaper"),
    createDynamicsCompressor: () => makeNode("comp"),
    createDelay: () => makeNode("delay"),
    createConvolver: () => makeNode("convolver"),
    createChannelSplitter: () => makeNode("splitter"),
    createChannelMerger: () => makeNode("merger"),
    resume() {
      this.resumeCalls++;
      this.state = "running";
      return Promise.resolve();
    },
    close() {
      this.closeCalls++;
      this.state = "closed";
      return Promise.resolve();
    },
  };
}

test("createGymnasiumIR caches data per sample rate and returns independent buffers", () => {
  clearIRCache();
  let bufferCalls = 0;
  const fakeCtx = {
    sampleRate: 44100,
    createBuffer: (ch, len, sr) => {
      bufferCalls++;
      return createFakeAudioBuffer(ch, len, sr);
    },
  };
  const b1 = createGymnasiumIR(fakeCtx);
  const b2 = createGymnasiumIR(fakeCtx);
  assert.equal(bufferCalls, 2);
  assert.equal(b1.getChannelData(0)[10000], b2.getChannelData(0)[10000]);
  b1.getChannelData(0)[10000] = 999;
  assert.notEqual(b2.getChannelData(0)[10000], 999);
});

test("VideoLiveProcessor disconnects wet branch after OFF delay, reconnects on ON, resumes, and disposes", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const origAudioContext = globalThis.AudioContext;
  let lastCtx = null;

  globalThis.AudioContext = class FakeAudioContext {
    constructor() {
      lastCtx = createWorkingFakeAudioContext();
      return lastCtx;
    }
  };

  try {
    const proc = new VideoLiveProcessor({}, { ...DEFAULT_SETTINGS, enabled: true });
    assert.equal(proc.ensureGraph(), true);
    assert.equal(proc.isWetConnected, true);

    // Turning OFF schedules wet disconnect after DISCONNECT_DELAY_MS.
    proc.applySettings({ ...DEFAULT_SETTINGS, enabled: false });
    assert.equal(proc.isWetConnected, true);
    t.mock.timers.tick(DISCONNECT_DELAY_MS - 10);
    assert.equal(proc.isWetConnected, true);
    t.mock.timers.tick(20);
    assert.equal(proc.isWetConnected, false);

    // Turning ON reconnects immediately and resumes suspended AudioContext.
    lastCtx.state = "suspended";
    proc.applySettings({ ...DEFAULT_SETTINGS, enabled: true });
    assert.equal(proc.isWetConnected, true);
    assert.equal(lastCtx.resumeCalls, 1);

    // Dispose cleans up context cleanly.
    proc.dispose();
    assert.equal(lastCtx.closeCalls, 1);
    assert.equal(proc.isAttached, false);
    assert.equal(proc.isWetConnected, false);
  } finally {
    globalThis.AudioContext = origAudioContext;
  }
});
