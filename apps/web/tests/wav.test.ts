/** T057 — WAV conversion for spoken answers (research R5: 16 kHz mono WAV). */
import { describe, expect, it } from 'vitest';
import { audioBufferToWav, downmix, encodeWav, resample } from '../src/lib/wav.js';

function header(buf: ArrayBuffer) {
  const v = new DataView(buf);
  const text = (o: number, n: number) => String.fromCharCode(...new Uint8Array(buf, o, n));
  return {
    riff: text(0, 4),
    wave: text(8, 4),
    fmt: text(12, 4),
    format: v.getUint16(20, true),
    channels: v.getUint16(22, true),
    sampleRate: v.getUint32(24, true),
    byteRate: v.getUint32(28, true),
    bits: v.getUint16(34, true),
    data: text(36, 4),
    dataBytes: v.getUint32(40, true),
    riffSize: v.getUint32(4, true),
  };
}

describe('wav', () => {
  it('encodes 16-bit PCM mono with a correct header', () => {
    const buf = encodeWav(new Float32Array([0, 1, -1, 0.5]), 16000);
    expect(header(buf)).toEqual({
      riff: 'RIFF',
      wave: 'WAVE',
      fmt: 'fmt ',
      format: 1,
      channels: 1,
      sampleRate: 16000,
      byteRate: 32000,
      bits: 16,
      data: 'data',
      dataBytes: 8,
      riffSize: 36 + 8,
    });
    const v = new DataView(buf);
    expect(v.getInt16(46, true)).toBe(32767);
    expect(v.getInt16(48, true)).toBe(-32768);
  });

  it('clips samples outside -1…1', () => {
    const v = new DataView(encodeWav(new Float32Array([2, -2]), 16000));
    expect(v.getInt16(44, true)).toBe(32767);
    expect(v.getInt16(46, true)).toBe(-32768);
  });

  it('downmixes channels by averaging', () => {
    expect([...downmix([new Float32Array([1, 0]), new Float32Array([0, 0])])]).toEqual([0.5, 0]);
  });

  it('resamples 48 kHz to 16 kHz', () => {
    const one = new Float32Array(48000).fill(0.25);
    const out = resample(one, 48000, 16000);
    expect(out.length).toBe(16000);
    expect(out[100]).toBeCloseTo(0.25);
  });

  it('turns a stereo 48 kHz recording into 16 kHz mono WAV', async () => {
    const left = new Float32Array(4800).fill(0.5);
    const right = new Float32Array(4800).fill(0);
    const blob = audioBufferToWav({
      numberOfChannels: 2,
      sampleRate: 48000,
      length: 4800,
      getChannelData: (c: number) => (c === 0 ? left : right),
    });
    expect(blob.type).toBe('audio/wav');
    const h = header(await blob.arrayBuffer());
    expect(h.channels).toBe(1);
    expect(h.sampleRate).toBe(16000);
    expect(h.dataBytes).toBe(1600 * 2);
  });
});
