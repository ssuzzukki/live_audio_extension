import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const { DEFAULT_SETTINGS } = require("../settings.js");
const {
  createRng,
  createWarmthCurve,
  computeAudioParams,
  createGymnasiumIR,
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
