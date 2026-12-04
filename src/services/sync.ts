import { useSyncExternalStore } from 'react';
import { AppState as RNAppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { File } from 'expo-file-system';
import { getState, isOnline, onCommit, onSaveError, replaceState, setState } from '../store/store';
import { buildSeed, DEFAULT_SETTINGS } from '../store/seed';
import { serverConfig, type ServerConfig } from './ai/remote';
import type { AppState, Settings, User, Visit } from '../types';
import { loadBlob } from './files';
import { crumb } from '../lib/crumbs';

// 中央資料伺服器同步(伺服器程式:local-ai-server/data_store.py)
//
// - 登入改由伺服器驗證;同一個帳號在任何裝置登入,都會下載同一份資料
// - 本機照常存一份(沒網路也能用),改過的資料在背景自動上傳,別人改的定時下載
// - 業務只下載自己的拜訪紀錄/行程/待辦;客戶、題庫、設定大家共用;管理者下載全部
// - 錄音、照片、檔案在「上傳」階段送到伺服器,其他裝置要看時再從伺服器讀取
//
// 找出「改了哪些資料」的方式:App 的資料都是不可變更新(改一筆就換一個新物件),
// 所以比對改變前後每筆資料的物件是否相同,就知道哪幾筆要上傳,不用改動既有的每個功能。

const META_KEY = 'himore-sync/v1';

type ArrayColl = 'users' | 'customers' | 'questions' | 'questionSets' | 'schedules' | 'visits' | 'preferences' | 'todos' | 'audit';
const ARRAY_COLLS: ArrayColl[] = ['users', 'customers', 'questions', 'questionSets', 'schedules', 'visits', 'preferences', 'todos', 'audit'];
/** 只有管理者的修改會上傳(業務改了也會被伺服器拒絕) */
const ADMIN_ONLY = new Set(['users', 'questions', 'questionSets', 'settings']);
/** 各裝置自己的設定,不跟伺服器同步 */
const DEVICE_SETTINGS: (keyof Settings)[] = ['aiServer', 'uploadOnWifiOnly', 'notifyEnabled', 'simulateFailureNext'];

interface Meta {
  serverUrl?: string;
  token?: string;
  user?: Omit<User, 'password'>;
  pwHash?: string; // 離線登入用(上次成功登入的密碼雜湊)
  rev: number;
  pending: Record<string, number>; // 待上傳:「類別:編號」→ 修改時間(毫秒)
  lastSyncAt?: string;
  lastError?: string;
}

let meta: Meta = { rev: 0, pending: {} };
let metaLoaded = false;
let applyingRemote = false;
let syncing = false;
let again = false;
let timer: ReturnType<typeof setTimeout> | null = null;
let interval: ReturnType<typeof setInterval> | null = null;
let serverHasData: boolean | null = null;
const listeners = new Set<() => void>();
let statusSnap = snapshot();

function snapshot() {
  return {
    active: isActive(),
    syncing,
    pending: Object.keys(meta.pending).length,
    lastSyncAt: meta.lastSyncAt,
    error: meta.lastError,
    account: meta.user?.account,
  };
}
function emit() {
  statusSnap = snapshot();
  listeners.forEach((l) => l());
}

async function saveMeta() {
  try {
    await AsyncStorage.setItem(META_KEY, JSON.stringify(meta));
  } catch {
    // 忽略
  }
}

/** App 啟動時、讀取本機資料之前呼叫:先載入登入憑證(畫面第一次出現時就知道要從伺服器讀原始檔) */
export async function loadSyncMeta() {
  if (metaLoaded) return;
  try {
    const raw = await AsyncStorage.getItem(META_KEY);
    if (raw) meta = { rev: 0, pending: {}, ...JSON.parse(raw) };
  } catch {
    // 忽略
  }
  metaLoaded = true;
}

let started = false;
/** 本機資料讀取完成後呼叫一次:開始追蹤修改與背景同步 */
export async function initSync() {
  await loadSyncMeta();
  if (started) return;
  started = true;
  onCommit(trackChanges);
  // 本機存檔失敗(網頁版儲存空間滿):下次重新完整下載,避免資料缺漏
  onSaveError(() => {
    meta.rev = 0;
    saveMeta();
  });
  RNAppState.addEventListener('change', (st) => {
    if (st === 'active') syncSoon(300);
  });
  if (isActive()) startLoop();
  emit();
}

/** 這台裝置目前是否用中央伺服器(已用伺服器帳號登入) */
export function isActive(): boolean {
  const s = getState();
  return !!(meta.token && meta.user && s.sessionUserId === meta.user.id && serverConfig());
}

function startLoop() {
  if (interval) return;
  interval = setInterval(() => syncSoon(0), 20000);
  syncSoon(500);
}
function stopLoop() {
  if (interval) clearInterval(interval);
  interval = null;
}

export function syncSoon(ms = 1500) {
  if (!isActive()) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    syncNow();
  }, ms);
}

// ---------------------------------------------------------------- 找出改過的資料

function ownerOf(coll: string, item: Record<string, unknown>): string | undefined {
  if (coll === 'visits' || coll === 'schedules') return item.salesId as string;
  if (coll === 'todos') return item.ownerId as string;
  return undefined;
}

function mark(key: string) {
  meta.pending[key] = Math.max(Date.now(), (meta.pending[key] || 0) + 1);
}

function trackChanges(prev: AppState, next: AppState) {
  if (applyingRemote || !isActive()) return;
  const admin = meta.user?.role === 'admin';
  let n = 0;
  for (const coll of ARRAY_COLLS) {
    if (prev[coll] === next[coll]) continue;
    if (!admin && ADMIN_ONLY.has(coll)) continue;
    const before = new Map((prev[coll] as { id: string }[]).map((x) => [x.id, x]));
    for (const item of next[coll] as { id: string }[]) {
      if (before.get(item.id) !== item) {
        mark(`${coll}:${item.id}`);
        n++;
      }
      before.delete(item.id);
    }
    // 不在新資料裡的 = 被刪除(稽核紀錄只會因筆數上限被移除,不同步刪除)
    if (coll !== 'audit')
      before.forEach((_, id) => {
        mark(`${coll}:${id}`);
        n++;
      });
  }
  if (admin && prev.settings !== next.settings) {
    mark('settings:main');
    n++;
  }
  if (n) {
    saveMeta();
    emit();
    syncSoon();
  }
}

function sharedSettings(st: Settings): Partial<Settings> {
  const out = { ...st } as Record<string, unknown>;
  DEVICE_SETTINGS.forEach((k) => delete out[k]);
  return out as Partial<Settings>;
}

function buildChange(s: AppState, key: string, at: number) {
  const [coll, id] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
  const updated = new Date(at).toISOString();
  if (coll === 'settings') return { coll, id, data: sharedSettings(s.settings), updated };
  const item = (s[coll as ArrayColl] as { id: string }[] | undefined)?.find((x) => x.id === id) as Record<string, unknown> | undefined;
  if (!item) return { coll, id, deleted: true, updated };
  return { coll, id, data: item, owner: ownerOf(coll, item), updated };
}

// ---------------------------------------------------------------- 連線

class HttpError extends Error {
  constructor(
    public status: number,
    msg: string,
  ) {
    super(msg);
  }
}

async function call<T>(cfg: ServerConfig, path: string, body?: unknown, token = meta.token, timeoutMs = 60000): Promise<T> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(`${cfg.url}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      signal: ctrl.signal,
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(cfg.key ? { 'X-Api-Key': cfg.key } : {}),
        ...(token ? { 'X-Token': token } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (!r.ok) {
      let msg = `HTTP ${r.status}`;
      try {
        const j = await r.json();
        if (j?.detail) msg = typeof j.detail === 'string' ? j.detail : JSON.stringify(j.detail);
      } catch {
        // 不是 JSON
      }
      if ([502, 503, 530].includes(r.status)) msg = '連不到資料伺服器(電腦或通道可能已關閉)';
      throw new HttpError(r.status, msg);
    }
    return (await r.json()) as T;
  } catch (e) {
    if (e instanceof HttpError) throw e;
    if (e instanceof Error && e.name === 'AbortError') throw new HttpError(0, '連線逾時');
    throw new HttpError(0, '連不到資料伺服器');
  } finally {
    clearTimeout(t);
  }
}

/** 伺服器是否有中央資料功能(AI 伺服器 v0.3.0 起)。登入頁用來決定走伺服器登入或本機登入 */
export async function detectDataServer(): Promise<boolean> {
  const cfg = serverConfig();
  if (!cfg) return (serverHasData = false);
  try {
    const h = await call<{ data?: boolean }>(cfg, '/health', undefined, undefined, 8000);
    serverHasData = !!h.data;
  } catch {
    // 連不上:沿用上次的結果(離線時仍可用上次的帳號登入)
    if (serverHasData === null) serverHasData = !!meta.token;
  }
  return serverHasData;
}

export function dataServerKnown(): boolean | null {
  return serverHasData;
}

// ---------------------------------------------------------------- 登入

type SyncChange = { coll: string; id: string; data?: Record<string, unknown> | null; deleted?: boolean; owner?: string | null; updated?: string };

function emptyState(base: AppState): AppState {
  return {
    ...base,
    users: [],
    customers: [],
    questions: [],
    questionSets: [],
    schedules: [],
    visits: [],
    preferences: [],
    todos: [],
    audit: [],
    outbox: [],
  };
}

/** 伺服器第一次使用:上傳帳號、題庫、示範客戶與設定(「從零開始」,不含示範拜訪紀錄) */
async function bootstrap(cfg: ServerConfig) {
  const seed = buildSeed();
  const now = new Date().toISOString();
  const changes: SyncChange[] = [];
  (['users', 'customers', 'questions', 'questionSets'] as const).forEach((coll) =>
    (seed[coll] as { id: string }[]).forEach((x) => changes.push({ coll, id: x.id, data: x as unknown as Record<string, unknown>, updated: now })),
  );
  changes.push({ coll: 'settings', id: 'main', data: sharedSettings(seed.settings) as Record<string, unknown>, updated: now });
  await call(cfg, '/data/bootstrap', { changes }, undefined);
}

export type ServerLoginResult = { ok: true; user: User; firstTime: boolean } | { ok: false; error: string; offline?: boolean };

export async function serverLogin(account: string, password: string): Promise<ServerLoginResult> {
  const cfg = serverConfig();
  if (!cfg) return { ok: false, error: '尚未設定伺服器' };
  let res: { token: string; user: User };
  try {
    try {
      res = await call<{ token: string; user: User }>(cfg, '/data/login', { account, password }, undefined);
    } catch (e) {
      if (e instanceof HttpError && e.status === 409) {
        await bootstrap(cfg);
        res = await call<{ token: string; user: User }>(cfg, '/data/login', { account, password }, undefined);
      } else throw e;
    }
  } catch (e) {
    const err = e as HttpError;
    // 離線:上次在這台裝置成功登入過的帳號,可以先用本機資料
    if (err.status === 0 && meta.user && meta.user.account.toLowerCase() === account.trim().toLowerCase() && meta.pwHash === hash(account, password)) {
      setState((s) => ({ ...s, sessionUserId: meta.user!.id }));
      startLoop();
      emit();
      return { ok: true, user: { ...(meta.user as User), password: '' }, firstTime: false };
    }
    return { ok: false, error: err.message || '登入失敗', offline: err.status === 0 };
  }

  const firstTime = meta.user?.id !== res.user.id || meta.serverUrl !== cfg.url;
  const replaced = firstTime || !Object.keys(meta.pending).length;
  if (replaced) {
    // 換了帳號或伺服器:這台裝置的資料改成伺服器上的資料(本機舊資料不上傳)
    // 同一帳號重新登入、本機也沒有未上傳的修改時,一樣整份重新下載:
    // 伺服器資料夾換過(例如錄 Demo 前換一份乾淨的資料、錄完換回來)時,舊的同步進度會漏資料
    const cur = getState();
    meta = { serverUrl: cfg.url, rev: 0, pending: {} };
    applyingRemote = true;
    // 先放入登入者本人:資料還在下載時,畫面也認得目前使用者(否則會被導回登入頁、看起來像登不進去)
    replaceState({ ...emptyState(cur), users: [{ ...res.user, password: '' }], sessionUserId: res.user.id, settings: { ...DEFAULT_SETTINGS, ...pickDevice(cur.settings) } as Settings });
    applyingRemote = false;
  }
  meta.token = res.token;
  meta.user = res.user;
  meta.serverUrl = cfg.url;
  meta.pwHash = hash(account, password);
  meta.lastError = undefined;
  await saveMeta();
  setState((s) => ({ ...s, sessionUserId: res.user.id }));
  startLoop();
  emit();
  // 資料整份重新下載時(換帳號/換伺服器,或同一帳號重新登入):等下載完再進首頁
  // (之前只有第一次登入才等,同一帳號重新登入時會在資料還沒下載前就進畫面、被導回登入頁)
  if (replaced) {
    try {
      await syncNow();
    } catch {
      syncSoon(2000);
    }
  } else syncSoon(200);
  return { ok: true, user: res.user, firstTime };
}

function pickDevice(st: Settings): Partial<Settings> {
  const out: Record<string, unknown> = {};
  DEVICE_SETTINGS.forEach((k) => {
    if (st[k] !== undefined) out[k] = st[k];
  });
  return out as Partial<Settings>;
}

/** 登出:保留本機資料(下次同一帳號登入可直接用),只清除登入憑證 */
export async function serverLogout() {
  if (meta.token && Object.keys(meta.pending).length) {
    try {
      await syncNow();
    } catch {
      // 忽略
    }
  }
  meta.token = undefined;
  await saveMeta();
  stopLoop();
  emit();
}

// ---------------------------------------------------------------- 同步

interface SyncResponse {
  rev: number;
  changes: SyncChange[];
  rejected: string[];
}

export async function syncNow(): Promise<void> {
  const cfg = serverConfig();
  if (!isActive() || !cfg) return;
  if (!isOnline()) return;
  if (syncing) {
    again = true;
    return;
  }
  syncing = true;
  emit();
  try {
    await uploadPendingFiles(cfg);
    const sent = { ...meta.pending };
    const s = getState();
    const changes = Object.entries(sent).map(([k, at]) => buildChange(s, k, at));
    if (changes.length) crumb(`同步:送出 ${changes.length} 筆`);
    const res = await call<SyncResponse>(cfg, '/data/sync', { since: meta.rev, changes }, meta.token, 120000);
    if (changes.length || res.changes.length) crumb(`同步:收到 ${res.changes.length} 筆、退回 ${res.rejected.length} 筆`);
    // 上傳中又被修改的資料保留待上傳,其餘清除
    Object.entries(sent).forEach(([k, at]) => {
      if (meta.pending[k] === at) delete meta.pending[k];
    });
    if (res.rev < meta.rev) {
      // 伺服器的版本號變小 = 資料庫換過(換資料夾或還原備份):清掉本機資料,整份重新下載
      applyingRemote = true;
      replaceState({ ...emptyState(getState()) });
      applyingRemote = false;
      meta.rev = 0;
      again = true;
      return;
    }
    const n = applyRemote(res.changes, new Set(res.rejected));
    if (res.changes.length) crumb(`同步:套用 ${n} 筆(其餘和手機上相同)`);
    meta.rev = res.rev;
    meta.lastSyncAt = new Date().toISOString();
    meta.lastError = undefined;
  } catch (e) {
    const err = e as HttpError;
    meta.lastError = err.message;
    if (err.status === 401 || err.status === 403) {
      // 帳號失效或停用:要求重新登入
      meta.token = undefined;
      stopLoop();
    }
  } finally {
    syncing = false;
    await saveMeta();
    emit();
    if (again) {
      again = false;
      syncSoon(300);
    }
  }
}

/** 套用伺服器的變更;回傳實際改變的筆數(伺服器回傳的內容和手機上一樣就略過,不重畫畫面) */
function applyRemote(changes: SyncChange[], rejected: Set<string>): number {
  if (!changes.length) return 0;
  let n = 0;
  applyingRemote = true;
  try {
    setState((st) => {
      const next = { ...st } as AppState;
      const byColl = new Map<string, SyncChange[]>();
      changes.forEach((c) => byColl.set(c.coll, [...(byColl.get(c.coll) || []), c]));
      byColl.forEach((list, coll) => {
        if (coll === 'settings') {
          const c = list[list.length - 1];
          if (c.data && (!meta.pending['settings:main'] || rejected.has('settings:main')))
            next.settings = { ...DEFAULT_SETTINGS, ...(c.data as Partial<Settings>), ...pickDevice(st.settings) } as Settings;
          return;
        }
        if (!ARRAY_COLLS.includes(coll as ArrayColl)) return;
        const arr = [...((st[coll as ArrayColl] as { id: string }[]) || [])];
        const idx = new Map(arr.map((x, i) => [x.id, i]));
        const removed = new Set<string>();
        list.forEach((c) => {
          const key = `${coll}:${c.id}`;
          // 本機還有沒上傳的修改:以本機為準(下次同步上傳);被伺服器拒絕的就改回伺服器版本
          if (meta.pending[key] && !rejected.has(key)) return;
          if (rejected.has(key)) delete meta.pending[key];
          const i = idx.get(c.id);
          if (c.deleted || !c.data) {
            if (i !== undefined) {
              removed.add(c.id);
              n++;
            }
            return;
          }
          // 伺服器回傳剛上傳的同一份資料:內容相同就保留手機上的,不觸發重畫
          if (i !== undefined && sameJson(arr[i], c.data)) return;
          n++;
          if (i !== undefined) arr[i] = c.data as unknown as { id: string };
          else {
            idx.set(c.id, arr.length);
            arr.push(c.data as unknown as { id: string });
          }
        });
        (next as unknown as Record<string, unknown>)[coll] = removed.size ? arr.filter((x) => !removed.has(x.id)) : arr;
      });
      if (!n) return st; // 全部和手機上相同:不改資料、不重畫
      // 拜訪紀錄依時間排序(新的在前)
      next.visits = [...next.visits].sort((a, b) => (b.visitAt || '').localeCompare(a.visitAt || ''));
      return next;
    });
  } finally {
    applyingRemote = false;
  }
  return n;
}

/** 兩份資料內容是否相同(不管欄位順序) */
function sameJson(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') return a === b;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => sameJson(x, (b as unknown[])[i]));
  if (Array.isArray(b)) return false;
  const ka = Object.keys(a as object).filter((k) => (a as Record<string, unknown>)[k] !== undefined);
  const kb = Object.keys(b as object).filter((k) => (b as Record<string, unknown>)[k] !== undefined);
  return ka.length === kb.length && ka.every((k) => sameJson((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

// ---------------------------------------------------------------- 原始檔(錄音、照片、文件)

type FileRef = { uri: string; kind: 'audio' | 'photo' | 'file'; name: string; mime: string };

function localFiles(v: Visit): FileRef[] {
  const r = v.raw;
  const out: FileRef[] = [];
  const audio = (uri: string | undefined, name: string) => uri && out.push({ uri, kind: 'audio', name, mime: 'audio/mp4' });
  if (r.audioParts?.length) r.audioParts.forEach((p, i) => audio(p.uri, `錄音_${i + 1}${ext(p.uri, '.m4a')}`));
  else audio(r.audioUri, r.audioImported?.name || `錄音${ext(r.audioUri || '', '.m4a')}`);
  r.dictation?.forEach((d, i) => audio(d.audioUri, `口述_${i + 1}${ext(d.audioUri || '', '.m4a')}`));
  r.supplements?.forEach((d, i) => audio(d.audioUri, `補充口述_${i + 1}${ext(d.audioUri || '', '.m4a')}`));
  r.attachments?.forEach((a) => out.push({ uri: a.uri, kind: a.kind === 'photo' ? 'photo' : 'file', name: a.name, mime: a.mimeType || (a.kind === 'photo' ? 'image/jpeg' : 'application/octet-stream') }));
  return out.filter((f) => f.uri && !/^https?:/.test(f.uri));
}

function ext(uri: string, fallback: string) {
  const m = uri.split('?')[0].match(/\.(\w{2,4})$/);
  return m ? `.${m[1].toLowerCase()}` : Platform.OS === 'web' && fallback === '.m4a' ? '.webm' : fallback;
}

/** 這筆拜訪還有沒上傳的原始檔 */
export function hasUnuploadedFiles(v: Visit): boolean {
  return localFiles(v).some((f) => !v.raw.remoteFiles?.[f.uri]);
}

/** 上傳一筆拜訪的原始檔(處理流程的「上傳」階段呼叫) */
export async function uploadVisitFiles(visitId: string, onProgress?: (m: string) => void): Promise<void> {
  const cfg = serverConfig();
  if (!isActive() || !cfg) return;
  const v = getState().visits.find((x) => x.id === visitId);
  if (!v) return;
  const todo = localFiles(v).filter((f) => !v.raw.remoteFiles?.[f.uri]);
  for (let i = 0; i < todo.length; i++) {
    const f = todo[i];
    onProgress?.(`上傳原始檔 ${i + 1}/${todo.length}`);
    let id = '';
    try {
      id = await uploadOne(cfg, visitId, f);
    } catch (e) {
      const err = e as HttpError;
      // 讀不到本機檔案(網頁版重新整理後錄音暫存已失效):標記起來,不再重試
      if (err.status === -1) id = '!';
      else throw e;
    }
    setState((s) => ({
      ...s,
      visits: s.visits.map((x) => (x.id === visitId ? { ...x, raw: { ...x.raw, remoteFiles: { ...(x.raw.remoteFiles || {}), [f.uri]: id } } } : x)),
    }));
  }
}

async function uploadOne(cfg: ServerConfig, visitId: string, f: FileRef): Promise<string> {
  const fd = new FormData();
  if (Platform.OS === 'web') {
    let blob: Blob;
    try {
      crumb(`同步上傳:讀檔 ${f.name}`);
      blob = await loadBlob(f.uri);
    } catch {
      crumb(`同步上傳:讀不到 ${f.name}`);
      throw new HttpError(-1, '讀不到檔案');
    }
    crumb(`同步上傳:送出 ${f.name}(${blob.size})`);
    fd.append('file', blob, f.name);
  } else {
    try {
      if (!new File(f.uri).exists) throw new Error('missing');
    } catch {
      throw new HttpError(-1, '讀不到檔案');
    }
    fd.append('file', { uri: f.uri, name: f.name, type: f.mime } as unknown as Blob);
  }
  fd.append('visit_id', visitId);
  fd.append('kind', f.kind);
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 10 * 60 * 1000);
  try {
    const r = await fetch(`${cfg.url}/data/files`, {
      method: 'POST',
      body: fd,
      signal: ctrl.signal,
      headers: { ...(cfg.key ? { 'X-Api-Key': cfg.key } : {}), ...(meta.token ? { 'X-Token': meta.token } : {}) },
    });
    if (!r.ok) throw new HttpError(r.status, `上傳失敗(HTTP ${r.status})`);
    return ((await r.json()) as { id: string }).id;
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(0, '上傳中斷,恢復連線後會自動重試');
  } finally {
    clearTimeout(t);
  }
}

/** 已完成處理、但原始檔還沒傳完的拜訪(例如上傳時斷線),同步時補傳 */
async function uploadPendingFiles(cfg: ServerConfig) {
  void cfg;
  const me = meta.user?.id;
  // 網頁版連草稿也先傳:網頁一重新載入,選好的檔案就讀不到了,先存到伺服器才不會遺失
  const list = getState().visits.filter(
    (v) => v.salesId === me && (v.status !== 'draft' || Platform.OS === 'web') && v.status !== 'processing' && hasUnuploadedFiles(v),
  );
  for (const v of list.slice(0, 3)) {
    try {
      await uploadVisitFiles(v.id);
    } catch {
      break; // 斷線就下次再傳
    }
  }
}

/** 播放/顯示用的網址:本機檔案還在就用本機的,否則改從伺服器讀取(在別的裝置上看) */
export function mediaUri(v: Visit | undefined, uri?: string): string | undefined {
  if (!uri) return uri;
  const id = v?.raw.remoteFiles?.[uri];
  const cfg = serverConfig();
  if (!id || id === '!' || !cfg || !meta.token) return uri;
  if (Platform.OS !== 'web') {
    try {
      if (new File(uri).exists) return uri;
    } catch {
      // 不是本機檔案
    }
  }
  return fileUrl(id);
}

export function fileUrl(id: string): string {
  const cfg = serverConfig();
  if (!cfg) return '';
  return `${cfg.url}/data/files/${id}?key=${encodeURIComponent(cfg.key)}&token=${encodeURIComponent(meta.token || '')}`;
}

/** 管理者下載 ZIP 的網址 */
export interface ExportQuery {
  owner?: string;
  customer?: string;
  customers?: string[]; // 多家客戶(AI 助理)
  visits?: string[]; // 指定哪幾次拜訪(AI 助理)
  from?: string;
  to?: string;
  audio?: boolean;
  kinds?: ('audio' | 'photo' | 'file' | 'report')[]; // 只打包某些內容(AI 助理)
  name?: string; // 壓縮檔檔名
}

function exportParams(q: ExportQuery): Record<string, string> {
  return {
    owner: q.owner || '',
    customer: q.customer || '',
    customers: (q.customers || []).join(','),
    visits: (q.visits || []).join(','),
    date_from: q.from || '',
    date_to: q.to || '',
    include_audio: q.audio === false ? '0' : '1',
    kinds: (q.kinds || []).join(','),
  };
}

export function exportZipUrl(q: ExportQuery): string {
  const cfg = serverConfig();
  if (!cfg) return '';
  const p = new URLSearchParams({ key: cfg.key, token: meta.token || '', ...exportParams(q), name: q.name || '' });
  return `${cfg.url}/data/export.zip?${p.toString()}`;
}

export interface ExportPreview {
  visits: number;
  audio: number;
  photo: number;
  file: number;
  bytes: number;
  report: boolean;
  keep_days?: number;
  expired: { visit_id: string; code: string; date: string; customer: string }[];
}

/** 打包前先問伺服器有幾個檔案、多大、哪些錄音已過保存期限(AI 助理的檔案卡片) */
export async function exportPreview(q: ExportQuery): Promise<ExportPreview> {
  const cfg = serverConfig();
  if (!cfg || !meta.token) throw new Error('尚未連上中央資料伺服器');
  try {
    return await call<ExportPreview>(cfg, `/data/export_preview?${new URLSearchParams(exportParams(q)).toString()}`);
  } catch (e) {
    if (e instanceof HttpError && e.status === 404) throw new Error('AI 伺服器版本太舊,還不能依條件打包檔案,請更新 data_store.py');
    throw e;
  }
}

/** 變更自己的密碼(伺服器模式) */
export async function changeServerPassword(pw: string): Promise<void> {
  const cfg = serverConfig();
  if (!cfg || !meta.user) throw new Error('尚未登入伺服器');
  await call(cfg, '/data/password', { password: pw });
  meta.pwHash = hash(meta.user.account, pw);
  await saveMeta();
}

export function syncUser() {
  return meta.user;
}

export function useSyncStatus() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    () => statusSnap,
    () => statusSnap,
  );
}

// ---------------------------------------------------------------- 密碼雜湊(離線登入比對用,SHA-256)

function hash(account: string, password: string): string {
  return sha256(`himore|${account.trim().toLowerCase()}|${password}`);
}

function sha256(ascii: string): string {
  const bytes = Array.from(unescape(encodeURIComponent(ascii)), (c) => c.charCodeAt(0));
  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6,
    0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb,
    0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee,
    0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];
  const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const l = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  for (let i = 7; i >= 0; i--) bytes.push(i >= 4 ? 0 : (l >>> (i * 8)) & 0xff);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let o = 0; o < bytes.length; o += 64) {
    const w: number[] = [];
    for (let i = 0; i < 16; i++) w[i] = (bytes[o + i * 4] << 24) | (bytes[o + i * 4 + 1] << 16) | (bytes[o + i * 4 + 2] << 8) | bytes[o + i * 4 + 3];
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const t1 = (h + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      h = g;
      g = f;
      f = e;
      e = (d + t1) | 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) | 0;
    }
    H[0] = (H[0] + a) | 0;
    H[1] = (H[1] + b) | 0;
    H[2] = (H[2] + c) | 0;
    H[3] = (H[3] + d) | 0;
    H[4] = (H[4] + e) | 0;
    H[5] = (H[5] + f) | 0;
    H[6] = (H[6] + g) | 0;
    H[7] = (H[7] + h) | 0;
  }
  return H.map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('');
}
