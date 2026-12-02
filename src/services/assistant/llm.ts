import { remoteAssistantJob, serverConfig } from '../ai/remote';
import type { AssistantLlm, ContentKey, FileKey, Intent, IntentKind, LlmLine } from './types';

// ---------------------------------------------------------------- 本機 AI 伺服器(真的語言模型)

const remote: AssistantLlm = {
  mock: false,
  intent: (message, history, isAdmin, onProgress) => remoteAssistantJob<Intent>({ mode: 'intent', message, history, is_admin: isAdmin }, onProgress),
  answer: (question, context, onProgress, label) => remoteAssistantJob({ mode: 'answer', question, context, label }, onProgress),
  merge: (question, lines, onProgress) => remoteAssistantJob({ mode: 'merge', question, lines }, onProgress),
  weekly: (period, context, onProgress, label) => remoteAssistantJob({ mode: 'weekly', period, context, label }, onProgress),
  screen: (question, context, onProgress, label) => remoteAssistantJob({ mode: 'screen', question, context, label }, onProgress),
};

// ---------------------------------------------------------------- 示範模式(沒有 AI 伺服器時:用關鍵字規則模擬,讓畫面與流程可以展示)

const STOP = /談過|提過|說過|是多少|多少|哪些|什麼|有沒有|有哪|客戶|拜訪|紀錄|目前|最近|請問|幫我|一下|的|了|嗎|呢|和|跟|與|及|是|在|有|要|都|我/g;

/** 問題拆成兩個字一組的關鍵詞(示範模式用來比對紀錄) */
function grams(q: string): string[] {
  const t = q.replace(/[\s,,。.!!??、:「」『』()()]/g, '').replace(STOP, ' ');
  const out = new Set<string>();
  for (const part of t.split(' ')) {
    if (part.length === 1) continue;
    for (let i = 0; i + 2 <= part.length; i++) out.add(part.slice(i, i + 2));
  }
  return [...out];
}

interface Frag {
  tag: string;
  owner: string; // 客戶簡稱
  label: string; // 採購需求與進展
  text: string;
}

/** 把送給模型的紀錄拆回一句一句(示範模式) */
function frags(context: string, head = /^\[(V\d+)\]\s+\S+\s+([^|]+)/): Frag[] {
  const out: Frag[] = [];
  let tag = '';
  let owner = '';
  for (const raw of context.split('\n')) {
    const line = raw.trim();
    const h = head.exec(line) || /^\[(C\d+)\]\s+([^|]+)/.exec(line);
    if (h) {
      tag = h[1];
      owner = h[2].trim();
      continue;
    }
    const sub = /^(V\d+)\s+[\d/]+:(.*)$/.exec(line);
    const body = sub ? sub[2] : line;
    const vtag = sub ? sub[1] : tag;
    for (const piece of body.split(';')) {
      const m = /^([^:]{2,12}):(.+)$/.exec(piece.trim());
      const label = m ? m[1] : '';
      const text = (m ? m[2] : piece).trim();
      if (text && !/^逐字稿/.test(label)) out.push({ tag: vtag, owner, label, text });
    }
  }
  return out;
}

const score = (text: string, g: string[]) => g.reduce((n, x) => n + (text.includes(x) ? 1 : 0), 0);

/** 示範模式的同義詞:問「商機」也找採購需求、商機線索;問「顧慮」也找客戶考量… */
const SYN: [RegExp, RegExp][] = [
  [/商機|機會|成交/, /採購需求|商機線索|預算|導入/],
  [/顧慮|抱怨|擔心|在意|考量/, /客戶考量|疑慮|擔心|在意|需規避/],
  [/競品|競爭|比較|其他廠牌/, /競品|比較|日精|海天|廠牌/],
  [/交期|到機|時程/, /交期|到機|時程|月前/],
  [/預算|金額|價格|報價/, /預算|報價|萬/],
  [/汰換|換機|擴線|擴廠/, /汰換|擴線|擴廠|新機/],
  [/跟進|待辦|下一步|承諾/, /後續行動|待辦|承諾|前寄|報價/],
];
const boost = (q: string, f: { label: string; text: string }) => SYN.reduce((n, [a, b]) => n + (a.test(q) && b.test(f.label + f.text) ? 2 : 0), 0);

const mock: AssistantLlm = {
  mock: true,
  async intent(message) {
    const m = message;
    let intent: IntentKind = 'ask';
    if (/^(你好|嗨|哈囉|hi|hello|謝謝|感謝)|你(能|可以|會)(做|幫)|怎麼用|能做什麼/i.test(m)) intent = 'help';
    else if (/改成|改為|更正|修正為|應該是|不是.+?(而)?是/.test(m)) intent = 'correct';
    else if (/錄音|照片|相片|附件|壓縮|打包|zip|原始檔/i.test(m)) intent = 'export_files';
    else if (/週報|周報|月報|總結/.test(m)) intent = 'weekly';
    else if (/匯出|整理成一份|輸出成|下載/.test(m)) intent = 'export_text';
    else if (/誰|哪些客戶|哪幾家|哪家|哪些公司/.test(m)) intent = 'find_customers';
    else if (/排行程|安排拜訪|刪除|密碼|登出/.test(m)) intent = 'other';
    const contents: ContentKey[] = [];
    const add = (k: ContentKey, re: RegExp) => re.test(m) && contents.push(k);
    add('supplement_text', /文字補充|補充文字/);
    add('supplement_voice', /口述補充|補充口述/);
    if (/補充/.test(m) && !contents.length) contents.push('supplement_text', 'supplement_voice');
    add('summary', /摘要/);
    add('answers', /題庫|回覆/);
    add('todos', /待辦/);
    add('transcript', /逐字稿/);
    add('purpose', /目的/);
    add('needs', /需求/);
    add('factory', /工廠|設備現況/);
    add('contacts', /聯絡人|接洽人|窗口/);
    add('competitors', /競品|競爭/);
    add('concerns', /顧慮|考量|偏好|抱怨/);
    add('next_steps', /後續|下一步/);
    add('report', /報告/);
    let files: FileKey[] = [];
    if (/全部|所有東西|全都|整筆/.test(m) && intent === 'export_files') files = ['audio', 'photo', 'file', 'report'];
    else {
      if (/錄音/.test(m)) files.push('audio');
      if (/照片|相片/.test(m)) files.push('photo');
      if (/附件|檔案(?!打包)/.test(m) && !/壓縮檔/.test(m.replace(/錄音檔/g, ''))) files.push('file');
      if (/報告/.test(m)) files.push('report');
    }
    let field = '';
    let oldV = '';
    let newV = '';
    if (intent === 'correct') {
      field = (/預算|報價|金額|價格|價錢|台數|數量|噸數|交期|型號|人數|電話/.exec(m) || [''])[0];
      const a = /從\s*([^\s改]+?)\s*改(?:成|為)\s*([^,,。!!??]+)/.exec(m);
      const b = /改(?:成|為)\s*([^,,。!!??]+)/.exec(m);
      const c = /不是\s*([^,,。]+?)\s*[,,]?\s*(?:而)?是\s*([^,,。!!??]+)/.exec(m);
      if (a) [oldV, newV] = [a[1], a[2]];
      else if (c) [oldV, newV] = [c[1], c[2]];
      else if (b) newV = b[1];
    }
    return {
      intent,
      customers: [],
      sales: [],
      date: '',
      topic: message,
      contents,
      files,
      field,
      old_value: oldV.trim(),
      new_value: newV.trim(),
      team: /大家|全組|所有業務|各業務|每個業務|團隊/.test(m),
    };
  },
  async answer(question, context) {
    const g = grams(question);
    const hits = frags(context)
      .map((f) => ({ f, n: score(f.label + f.text, g) + boost(question, f) }))
      .filter((x) => x.n > 0 && !/^(拜訪目的|拜訪目的與結果)$/.test(x.f.label))
      .sort((a, b) => b.n - a.n)
      .slice(0, 6);
    const multi = new Set(hits.map((h) => h.f.owner)).size > 1;
    return { found: hits.length > 0, lines: hits.map(({ f }) => ({ text: `${multi ? `${f.owner}:` : ''}${f.label ? `${f.label}:` : ''}${f.text}`, refs: [f.tag] })) };
  },
  async merge(_q, lines) {
    const seen = new Set<string>();
    return { found: true, lines: lines.filter((l) => !seen.has(l.text) && seen.add(l.text)).slice(0, 10) };
  },
  async weekly(_p, context) {
    const fs = frags(context);
    const pick = (re: RegExp): LlmLine[] =>
      fs
        .filter((f) => re.test(f.label))
        .slice(0, 6)
        .map((f) => ({ text: `${f.owner}:${f.text}`, refs: [f.tag] }));
    return {
      highlights: pick(/採購需求|商機/),
      concerns: pick(/客戶考量|需規避|疑慮/),
      competitors: pick(/競品/),
      followups: pick(/後續行動|待辦/),
    };
  },
  async screen(question, context) {
    const g = grams(question);
    const best = new Map<string, { reason: string; refs: string[]; n: number }>();
    let cust = '';
    for (const raw of context.split('\n')) {
      const h = /^\[(C\d+)\]/.exec(raw.trim());
      if (h) cust = h[1];
      const n = score(raw, g) + boost(question, { label: '', text: raw });
      if (!cust || n < Math.min(2, g.length)) continue;
      const v = /^\s*(V\d+)\s/.exec(raw);
      const cur = best.get(cust);
      if (!cur || n > cur.n) best.set(cust, { reason: raw.replace(/^\s*(\[C\d+\]|V\d+\s+[\d/]+:)\s*/, '').slice(0, 60), refs: v ? [v[1]] : [], n });
    }
    return { matches: [...best.entries()].map(([customer, x]) => ({ customer, reason: x.reason, refs: x.refs })) };
  },
};

/** 有設定 AI 伺服器就用真的語言模型;沒有就用示範模式 */
export const assistantLlm = (): AssistantLlm => (serverConfig() ? remote : mock);
