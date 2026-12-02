import { useSyncExternalStore } from 'react';
import { getState } from '../../store/store';
import { applyCorrections } from '../../store/actions';
import { uid } from '../../lib/util';
import { runAssistant, type Pending } from './engine';
import type { Block, ChatMsg, Choice } from './types';

/**
 * AI 助理的對話狀態(前台對話頁與後台側欄共用)
 * - 只存在記憶體:離開頁面再回來還在,按「新對話」或換人登入就清空
 */
interface ChatState {
  userId: string;
  msgs: ChatMsg[];
  busy: boolean;
  pending: Pending | null;
}

let state: ChatState = { userId: '', msgs: [], busy: false, pending: null };
const subs = new Set<() => void>();
const set = (patch: Partial<ChatState>) => {
  state = { ...state, ...patch };
  subs.forEach((f) => f());
};
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => subs.delete(f);
};
const snapshot = () => state;
const nowIso = () => new Date().toISOString();

function ensureUser() {
  const u = getState().sessionUserId || '';
  if (u !== state.userId) state = { userId: u, msgs: [], busy: false, pending: null };
}

const patchMsg = (id: string, p: Partial<ChatMsg>) => set({ msgs: state.msgs.map((m) => (m.id === id ? { ...m, ...p } : m)) });

/** 給語言模型看的前幾輪對話(助理的回覆只取文字摘要) */
function historyText(): { role: string; text: string }[] {
  return state.msgs
    .filter((m) => !m.pending && !m.error)
    .slice(-6)
    .map((m) => ({
      role: m.role,
      text:
        m.text ||
        (m.blocks || [])
          .map((b) => (b.kind === 'text' ? b.text : b.kind === 'lines' ? `${b.title || ''}${b.lines.map((l) => l.text).join(';')}` : b.kind === 'doc' ? b.title : b.kind === 'file' ? b.filename : ''))
          .filter(Boolean)
          .join(' ')
          .slice(0, 300),
    }));
}

async function run(userText: string, msg: string, patch: Choice['patch'] | null) {
  ensureUser();
  if (state.busy) return;
  const history = historyText();
  const u: ChatMsg = { id: uid('m'), role: 'user', text: userText, at: nowIso() };
  const a: ChatMsg = { id: uid('m'), role: 'assistant', pending: true, progress: '正在查詢拜訪紀錄…', at: nowIso() };
  const pending = patch ? state.pending : null;
  set({ msgs: [...state.msgs, u, a], busy: true, pending: patch ? state.pending : null });
  try {
    const r = await runAssistant(msg, history, pending, patch, (p) => patchMsg(a.id, { progress: p }));
    patchMsg(a.id, { pending: false, progress: undefined, blocks: r.blocks });
    set({ busy: false, pending: r.pending });
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e);
    patchMsg(a.id, { pending: false, progress: undefined, error: true, blocks: [{ kind: 'text', text: `處理失敗:${m}`, tone: 'warn' }] });
    set({ busy: false });
  }
}

export function sendMessage(text: string) {
  const t = text.trim();
  if (t) void run(t, t, null);
}

/** 點了回覆裡的選項 */
export function chooseOption(c: Choice) {
  if (c.patch && state.pending) void run(c.label, c.label, c.patch);
  else if (c.send) sendMessage(c.send);
}

function updateBlock(msgId: string, blockIndex: number, fn: (b: Block) => Block) {
  const m = state.msgs.find((x) => x.id === msgId);
  if (!m?.blocks) return;
  patchMsg(msgId, { blocks: m.blocks.map((b, i) => (i === blockIndex ? fn(b) : b)) });
}

/** 確認修改卡片:勾選/取消勾選一列 */
export function toggleConfirmItem(msgId: string, blockIndex: number, itemId: string) {
  updateBlock(msgId, blockIndex, (b) =>
    b.kind === 'confirm' && b.status === 'pending' ? { ...b, groups: b.groups.map((g) => ({ ...g, items: g.items.map((it) => (it.id === itemId ? { ...it, checked: !it.checked } : it)) })) } : b,
  );
}

/** 確認修改卡片:按「確認修改」才真的改資料 */
export function confirmCorrections(msgId: string, blockIndex: number) {
  const m = state.msgs.find((x) => x.id === msgId);
  const b = m?.blocks?.[blockIndex];
  if (!b || b.kind !== 'confirm' || b.status !== 'pending') return;
  const items = b.groups.flatMap((g) => g.items.filter((it) => it.checked));
  if (!items.length) return;
  const n = applyCorrections(items.map((it) => ({ visitId: it.visitId, path: it.path, label: it.label, before: it.before, after: it.after, oldValue: it.oldValue, newValue: it.highlight })));
  updateBlock(msgId, blockIndex, (x) => (x.kind === 'confirm' ? { ...x, status: 'applied' } : x));
  const skipped = items.length - n;
  set({
    msgs: [
      ...state.msgs,
      {
        id: uid('m'),
        role: 'assistant',
        at: nowIso(),
        blocks: [
          {
            kind: 'text',
            text: n
              ? `已修改 ${n} 處${skipped ? `(另有 ${skipped} 處內容已被改過,沒有動)` : ''}。報告上會標示「業務更正」,主管看得到修改前的內容。`
              : '內容已經被改過,這次沒有修改任何地方。',
          },
        ],
      },
    ],
    pending: null,
  });
}

export function cancelCorrections(msgId: string, blockIndex: number) {
  updateBlock(msgId, blockIndex, (x) => (x.kind === 'confirm' ? { ...x, status: 'cancelled' } : x));
  set({ msgs: [...state.msgs, { id: uid('m'), role: 'assistant', at: nowIso(), blocks: [{ kind: 'text', text: '好的,沒有修改。' }] }], pending: null });
}

export function resetChat() {
  ensureUser();
  if (state.busy) return;
  set({ msgs: [], pending: null });
}

export function useAssistantChat() {
  ensureUser();
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
