/**
 * 從檔頭讀出錄音長度(毫秒),不用 <audio> 播放元件。
 * iPhone 的瀏覽器建立播放元件讀長度後,元件被回收時可能讓網頁當掉重新載入,
 * 所以網頁版改成直接解析檔案:m4a/mp4/mov(mvhd)、wav(fmt + data)、mp3(估算)。
 * 讀不出來就回傳 undefined。
 */
export async function durationFromHeader(b: Blob): Promise<number | undefined> {
  try {
    const head = await view(b, 0, Math.min(b.size, 12));
    if (head.byteLength < 12) return undefined;
    const t4 = fourcc(head, 4);
    if (t4 === 'ftyp' || t4 === 'moov' || t4 === 'wide' || t4 === 'mdat' || t4 === 'free') return await mp4(b);
    if (fourcc(head, 0) === 'RIFF' && fourcc(head, 8) === 'WAVE') return await wav(b);
    return await mp3(b);
  } catch {
    return undefined;
  }
}

async function view(b: Blob, start: number, end: number): Promise<DataView> {
  return new DataView(await b.slice(start, end).arrayBuffer());
}

function fourcc(d: DataView, p: number): string {
  if (p + 4 > d.byteLength) return '';
  return String.fromCharCode(d.getUint8(p), d.getUint8(p + 1), d.getUint8(p + 2), d.getUint8(p + 3));
}

/** m4a / mp4 / mov:找最上層的 moov,讀裡面的 mvhd(timescale、duration) */
async function mp4(b: Blob): Promise<number | undefined> {
  let off = 0;
  for (let guard = 0; off + 8 <= b.size && guard < 200; guard++) {
    const h = await view(b, off, Math.min(off + 16, b.size));
    let len = h.getUint32(0);
    let hdr = 8;
    if (len === 1) {
      if (h.byteLength < 16) return undefined;
      len = h.getUint32(8) * 2 ** 32 + h.getUint32(12);
      hdr = 16;
    } else if (len === 0) len = b.size - off;
    if (len < hdr) return undefined;
    if (fourcc(h, 4) === 'moov') {
      const m = await view(b, off + hdr, Math.min(off + len, off + hdr + 4 * 1024 * 1024, b.size));
      let p = 0;
      while (p + 8 <= m.byteLength) {
        const l = m.getUint32(p);
        if (fourcc(m, p + 4) === 'mvhd') {
          const v = m.getUint8(p + 8);
          let scale: number;
          let dur: number;
          if (v === 1) {
            scale = m.getUint32(p + 28);
            dur = m.getUint32(p + 32) * 2 ** 32 + m.getUint32(p + 36);
          } else {
            scale = m.getUint32(p + 20);
            dur = m.getUint32(p + 24);
          }
          return scale ? Math.round((dur / scale) * 1000) : undefined;
        }
        if (l < 8) return undefined;
        p += l;
      }
      return undefined;
    }
    off += len;
  }
  return undefined;
}

/** wav:fmt 區塊的 byteRate + data 區塊大小 */
async function wav(b: Blob): Promise<number | undefined> {
  const d = await view(b, 0, Math.min(b.size, 64 * 1024));
  let p = 12;
  let byteRate = 0;
  while (p + 8 <= d.byteLength) {
    const id = fourcc(d, p);
    const size = d.getUint32(p + 4, true);
    if (id === 'fmt ' && p + 16 <= d.byteLength) byteRate = d.getUint32(p + 16, true);
    if (id === 'data') {
      const dataSize = Math.min(size, b.size - p - 8);
      return byteRate ? Math.round((dataSize / byteRate) * 1000) : undefined;
    }
    p += 8 + size + (size % 2);
  }
  return undefined;
}

const MP3_BITRATES: Record<string, number[]> = {
  // MPEG-1 Layer III
  '1': [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
  // MPEG-2 / 2.5 Layer III
  '2': [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
};
const MP3_RATES: Record<number, number[]> = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };

/** mp3:有 Xing/Info 標頭就用總影格數,沒有就用位元率估算 */
async function mp3(b: Blob): Promise<number | undefined> {
  let start = 0;
  const id3 = await view(b, 0, Math.min(b.size, 10));
  if (id3.byteLength >= 10 && String.fromCharCode(id3.getUint8(0), id3.getUint8(1), id3.getUint8(2)) === 'ID3') {
    start = 10 + (((id3.getUint8(6) & 0x7f) << 21) | ((id3.getUint8(7) & 0x7f) << 14) | ((id3.getUint8(8) & 0x7f) << 7) | (id3.getUint8(9) & 0x7f));
  }
  const d = await view(b, start, Math.min(b.size, start + 16 * 1024));
  for (let p = 0; p + 4 <= d.byteLength; p++) {
    if (d.getUint8(p) !== 0xff || (d.getUint8(p + 1) & 0xe0) !== 0xe0) continue;
    const b1 = d.getUint8(p + 1);
    const b2 = d.getUint8(p + 2);
    const b3 = d.getUint8(p + 3);
    const ver = (b1 >> 3) & 3; // 3=MPEG1 2=MPEG2 0=MPEG2.5
    const layer = (b1 >> 1) & 3; // 1=Layer III
    if (ver === 1 || layer !== 1) continue;
    const bi = (b2 >> 4) & 15;
    const si = (b2 >> 2) & 3;
    if (bi === 0 || bi === 15 || si === 3) continue;
    const kbps = MP3_BITRATES[ver === 3 ? '1' : '2'][bi];
    const rate = MP3_RATES[ver][si];
    const mono = ((b3 >> 6) & 3) === 3;
    const samplesPerFrame = ver === 3 ? 1152 : 576;
    // Xing / Info(VBR 檔案常見)
    const side = ver === 3 ? (mono ? 17 : 32) : mono ? 9 : 17;
    const x = p + 4 + side;
    const tag = fourcc(d, x);
    if ((tag === 'Xing' || tag === 'Info') && x + 12 <= d.byteLength && d.getUint32(x + 4) & 1) {
      const frames = d.getUint32(x + 8);
      return Math.round(((frames * samplesPerFrame) / rate) * 1000);
    }
    return Math.round((((b.size - start - p) * 8) / (kbps * 1000)) * 1000);
  }
  return undefined;
}
