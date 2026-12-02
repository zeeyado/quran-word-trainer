// Read the first MPEG audio frame of an MP3 and say how the file declares itself.
// "Info" = constant bitrate with a header, "Xing" or "VBRI" = variable bitrate, null = no header.

const BR1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const BR2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
const SR: Record<number, number[]> = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };

export interface FrameInfo {
  offset: number;
  kbps: number;
  hz: number;
  mono: boolean;
  /** MPEG version 1 has 1152 samples in a layer 3 frame, versions 2 and 2.5 have 576. */
  samplesPerFrame: number;
  tag: "Xing" | "Info" | "VBRI" | null;
  frames: number | null;
  encoder: string | null;
}

/** Size in bytes of an ID3v2 tag at the start of `b`, or 0. */
export function id3Size(b: Uint8Array): number {
  if (b.length < 10 || b[0] !== 0x49 || b[1] !== 0x44 || b[2] !== 0x33) return 0;
  return 10 + (((b[6] & 0x7f) << 21) | ((b[7] & 0x7f) << 14) | ((b[8] & 0x7f) << 7) | (b[9] & 0x7f));
}

/** Parse the first MPEG layer 3 frame found in `b`; null when there is none. */
export function firstFrame(b: Uint8Array): FrameInfo | null {
  for (let i = 0; i + 4 <= b.length; i++) {
    if (b[i] !== 0xff || (b[i + 1] & 0xe0) !== 0xe0) continue;
    const ver = (b[i + 1] >> 3) & 3, layer = (b[i + 1] >> 1) & 3;
    const bri = b[i + 2] >> 4, sri = (b[i + 2] >> 2) & 3;
    if (ver === 1 || layer !== 1 || bri === 0 || bri === 15 || sri === 3) continue;
    const kbps = (ver === 3 ? BR1 : BR2)[bri], hz = SR[ver][sri];
    const mono = (b[i + 3] >> 6) === 3;
    const win = b.subarray(i, i + 200);
    const txt = String.fromCharCode(...win);
    const m = /Xing|Info|VBRI/.exec(txt);
    let frames: number | null = null, encoder: string | null = null;
    if (m && m[0] !== "VBRI") {
      const o = m.index + 4;
      const flags = ((win[o] << 24) | (win[o + 1] << 16) | (win[o + 2] << 8) | win[o + 3]) >>> 0;
      if (flags & 1) frames = ((win[o + 4] << 24) | (win[o + 5] << 16) | (win[o + 6] << 8) | win[o + 7]) >>> 0;
      const l = /LAME[0-9.a-z ()]{0,9}|Lavc[0-9.]{0,9}/.exec(txt);
      encoder = l ? l[0].trim() : null;
    }
    return { offset: i, kbps, hz, mono, samplesPerFrame: ver === 3 ? 1152 : 576, tag: (m ? m[0] : null) as FrameInfo["tag"], frames, encoder };
  }
  return null;
}
