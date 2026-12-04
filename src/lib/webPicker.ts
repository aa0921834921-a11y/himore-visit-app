/**
 * 網頁版選檔:整個網頁共用「一個」隱藏的檔案欄位。
 * expo-document-picker 每按一次就新建一個欄位、選完再刪掉;在 iPhone 上連按幾次會留下好幾個沒關掉的欄位,
 * 而且第二、三次打開「檔案」時網頁常被系統關掉重新載入(閃白)。共用一個欄位、上一次還沒結束就不重開。
 */
import { crumb } from './crumbs';

export interface WebPicked {
  uri: string;
  name: string;
  size: number;
  mimeType: string;
  file: File;
}

let input: HTMLInputElement | null = null;
let pending: ((r: { canceled: boolean; assets: WebPicked[] }) => void) | null = null;

function ensureInput(): HTMLInputElement {
  if (input && document.body.contains(input)) return input;
  input = document.createElement('input');
  input.type = 'file';
  // 不用 display:none(iPhone 有時不認),改成看不見的 1px
  Object.assign(input.style, { position: 'fixed', left: '-100px', top: '0', width: '1px', height: '1px', opacity: '0' });
  input.setAttribute('aria-hidden', 'true');
  input.tabIndex = -1;
  input.addEventListener('change', () => {
    const files = Array.from(input?.files || []);
    finish(
      files.length
        ? { canceled: false, assets: files.map((f) => ({ uri: URL.createObjectURL(f), name: f.name, size: f.size, mimeType: f.type, file: f })) }
        : { canceled: true, assets: [] },
    );
  });
  input.addEventListener('cancel', () => finish({ canceled: true, assets: [] }));
  document.body.appendChild(input);
  return input;
}

function finish(r: { canceled: boolean; assets: WebPicked[] }) {
  if (r.canceled && pending) crumb('選擇器:取消');
  const p = pending;
  pending = null;
  if (input) {
    input.value = '';
    input.blur();
  }
  p?.(r);
}

export function webPickFiles(opts: { accept?: string[]; multiple?: boolean } = {}): Promise<{ canceled: boolean; assets: WebPicked[] }> {
  // 上一次的選擇器還開著(使用者連按):不再開新的,等那一次的結果
  if (pending) {
    crumb('選擇器:上一次還開著,略過');
    return Promise.resolve({ canceled: true, assets: [] });
  }
  const el = ensureInput();
  el.accept = (opts.accept || []).join(',');
  el.multiple = !!opts.multiple;
  el.value = '';
  return new Promise((resolve) => {
    pending = resolve;
    // 舊瀏覽器沒有 cancel 事件:回到網頁 1.5 秒後還沒選到檔案,就當作取消
    const onFocus = () => {
      window.removeEventListener('focus', onFocus);
      setTimeout(() => {
        if (pending === resolve && !(el.files && el.files.length)) finish({ canceled: true, assets: [] });
      }, 1500);
    };
    window.addEventListener('focus', onFocus);
    el.click();
  });
}

/** 選檔(網頁用共用欄位,App 用 expo-document-picker),回傳格式跟 expo-document-picker 相同 */
export async function pickDocument(opts: { type?: string[]; multiple?: boolean }): Promise<{ canceled: boolean; assets: { uri: string; name: string; size?: number; mimeType?: string; file?: File }[] }> {
  const { Platform } = await import('react-native');
  if (Platform.OS === 'web') return webPickFiles({ accept: opts.type, multiple: opts.multiple });
  const DocumentPicker = await import('expo-document-picker');
  const r = await DocumentPicker.getDocumentAsync({ type: opts.type || '*/*', multiple: opts.multiple, copyToCacheDirectory: true });
  return r.canceled ? { canceled: true, assets: [] } : { canceled: false, assets: r.assets.map((a) => ({ uri: a.uri, name: a.name, size: a.size, mimeType: a.mimeType })) };
}

/** 用完就不需要的暫存網址(例如只讀內容的文字檔)釋放掉 */
export function releasePicked(uri?: string) {
  if (uri && uri.startsWith('blob:') && typeof URL !== 'undefined') {
    try {
      URL.revokeObjectURL(uri);
    } catch {
      // 忽略
    }
  }
}
