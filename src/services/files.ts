import { Platform } from "react-native";
import { Directory, File, Paths } from "expo-file-system";
import { getState, setState } from "../store/store";
import { durationFromHeader } from "../lib/audioMeta";

// 錄音檔存在 App 的文件夾(只在本機)。網頁版沒有檔案系統,錄音以瀏覽器暫存網址保存,重新整理後無法回放。

const isWeb = Platform.OS === "web";

function recordingsDir(): Directory {
  const dir = new Directory(Paths.document, "recordings");
  if (!dir.exists) dir.create({ intermediates: true });
  return dir;
}

/** 把錄音暫存檔搬到 App 文件夾,回傳新位置 */
export function persistAudio(tempUri: string, name: string): string {
  if (isWeb) {
    stashWebBlob(tempUri);
    return tempUri;
  }
  if (!tempUri) return tempUri;
  try {
    const src = new File(tempUri);
    const ext = src.extension || ".m4a";
    const dest = new File(
      recordingsDir(),
      `${name}${ext.startsWith(".") ? ext : `.${ext}`}`,
    );
    if (dest.exists) dest.delete();
    src.copySync(dest);
    return dest.uri;
  } catch {
    return tempUri;
  }
}

export function deleteAudio(uri?: string) {
  if (isWeb || !uri) return;
  try {
    const f = new File(uri);
    if (f.exists) f.delete();
  } catch {
    // 檔案已不存在
  }
}

/** 錄音檔佔用空間(位元組) */
export function audioUsageBytes(): number {
  if (isWeb) return 0;
  try {
    return recordingsDir()
      .list()
      .reduce(
        (sum, item) =>
          item instanceof File ? sum + (item.info().size || 0) : sum,
        0,
      );
  } catch {
    return 0;
  }
}

export function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

/** 依後台設定的保存天數,刪除已入庫且過期的錄音檔 */
export function cleanupExpiredAudio() {
  const s = getState();
  const limit = Date.now() - s.settings.retentionDays * 86400000;
  const expired = s.visits.filter(
    (v) =>
      v.status === "confirmed" &&
      v.raw.audioUri &&
      !v.raw.audioDeleted &&
      new Date(v.visitAt).getTime() < limit,
  );
  if (!expired.length) return;
  expired.forEach((v) => {
    deleteAudio(v.raw.audioUri);
    v.raw.audioParts?.forEach((p) => deleteAudio(p.uri));
    v.raw.dictation?.forEach((d) => deleteAudio(d.audioUri));
  });
  const ids = new Set(expired.map((v) => v.id));
  setState((st) => ({
    ...st,
    visits: st.visits.map((v) =>
      ids.has(v.id)
        ? {
            ...v,
            raw: {
              ...v.raw,
              audioUri: undefined,
              audioParts: undefined,
              audioDeleted: true,
            },
          }
        : v,
    ),
  }));
}

/** 照片、檔案:複製到 App 文件夾(網頁版保留瀏覽器暫存網址,重新整理後無法開啟) */
export function persistAttachment(uri: string, name: string): string {
  if (isWeb) {
    stashWebBlob(uri);
    return uri;
  }
  if (!uri) return uri;
  try {
    const dir = new Directory(Paths.document, "attachments");
    if (!dir.exists) dir.create({ intermediates: true });
    const safe = name.replace(/[\\/:*?"<>|]/g, "_");
    const dest = new File(dir, `${Date.now()}_${safe}`);
    new File(uri).copySync(dest);
    return dest.uri;
  } catch {
    return uri;
  }
}

/** 讀取音檔長度(毫秒);讀不到回傳 undefined */
export async function audioDurationMs(
  uri: string,
  file?: Blob,
): Promise<number | undefined> {
  if (!uri) return undefined;
  if (isWeb) {
    // 先直接讀檔頭(m4a、mp4、wav、mp3),不建立播放元件
    try {
      const ms = await durationFromHeader(file || (await (await fetch(uri)).blob()));
      if (ms) return ms;
    } catch {
      // 讀不到就往下
    }
    // iPhone/iPad:不用 <audio> 讀長度(元件回收時可能讓網頁當掉重新載入),讀不出來就留空,由 AI 伺服器計算
    if (IOS_WEB) return undefined;
    return new Promise((resolve) => {
      const a = new Audio();
      let finished = false;
      const done = (v?: number) => {
        if (finished) return;
        finished = true;
        // 不要設 src = "":瀏覽器會改去讀「目前網頁」當成音檔
        a.removeAttribute("src");
        a.load();
        resolve(v);
      };
      const t = setTimeout(() => done(undefined), 5000);
      a.preload = "metadata";
      a.onloadedmetadata = () => {
        clearTimeout(t);
        done(
          Number.isFinite(a.duration)
            ? Math.round(a.duration * 1000)
            : undefined,
        );
      };
      a.onerror = () => {
        clearTimeout(t);
        done(undefined);
      };
      a.src = uri;
    });
  }
  try {
    const { createAudioPlayer } = await import("expo-audio");
    const p = createAudioPlayer({ uri });
    const start = Date.now();
    while (Date.now() - start < 5000) {
      if (p.isLoaded && p.duration > 0) break;
      await new Promise((r) => setTimeout(r, 150));
    }
    const d = p.duration > 0 ? Math.round(p.duration * 1000) : undefined;
    p.remove();
    return d;
  } catch {
    return undefined;
  }
}

/** 讀取使用者選的文字檔內容(文字補充可以直接匯入 .txt):網頁用 fetch,App 用 expo-file-system */
export async function readTextFile(uri: string, file?: Blob): Promise<string> {
  let t: string;
  if (Platform.OS === 'web') t = file ? await file.text() : await (await fetch(uri)).text();
  else t = await new File(uri).text();
  return t.replace(/^﻿/, '').trim();
}

// ---------------------------------------------------------------- 網頁版:選的檔案另存一份在瀏覽器資料庫
// iPhone Safari 在選檔、錄影或記憶體吃緊時會把網頁重新載入,原本的暫存網址(blob:)就失效,
// 錄音和附件會「看得到名字卻上傳不了」。所以選好的檔案另外存進 IndexedDB,讀不到暫存網址時改從這裡拿。

/** iPhone/iPad 的瀏覽器(Safari、Chrome 都是同一個核心) */
const IOS_WEB =
  isWeb &&
  typeof navigator !== 'undefined' &&
  (/iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent)));

const IDB_NAME = 'himore-files';
// iPhone/iPad(Safari、Chrome 都是同一個核心)的 IndexedDB 存放檔案(Blob)不穩定,
// 實測會讓網頁當掉、白畫面,所以 iPhone/iPad 不用這個備份
const IDB_OK = isWeb && typeof indexedDB !== 'undefined' && !IOS_WEB;
const IDB_STORE = 'blobs';
const KEEP_DAYS = 7;

function idb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(IDB_STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbDo<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await idb();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, mode);
    const r = fn(tx.objectStore(IDB_STORE));
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

/** 把網頁暫存網址的檔案另存到 IndexedDB(背景執行,失敗不影響使用) */
export function stashWebBlob(uri?: string) {
  if (!IDB_OK || !uri || !uri.startsWith('blob:')) return;
  fetch(uri)
    .then((r) => r.blob())
    .then((blob) => idbDo('readwrite', (s) => s.put({ blob, at: Date.now() }, uri)))
    .catch(() => {});
}

/** 讀檔案內容:先用暫存網址,失效時改從 IndexedDB 拿(網頁重新載入後也讀得到) */
export async function loadBlob(uri: string): Promise<Blob> {
  try {
    return await (await fetch(uri)).blob();
  } catch (e) {
    if (!IDB_OK) throw e;
    const rec = (await idbDo('readonly', (s) => s.get(uri))) as { blob: Blob } | undefined;
    if (rec?.blob) return rec.blob;
    throw e;
  }
}

/** 清掉 7 天前另存的檔案 */
export function cleanupWebBlobs() {
  if (!IDB_OK) return;
  const limit = Date.now() - KEEP_DAYS * 86400000;
  idb()
    .then((db) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const req = tx.objectStore(IDB_STORE).openCursor();
      req.onsuccess = () => {
        const cur = req.result;
        if (!cur) return;
        if (!(cur.value?.at > limit)) cur.delete();
        cur.continue();
      };
    })
    .catch(() => {});
}
