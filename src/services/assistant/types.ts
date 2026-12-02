/** AI 助理的資料型別(對話訊息、回覆裡的各種卡片) */

/** 出處:回答根據的是哪一次拜訪(點了打開那筆紀錄) */
export interface Ref {
  visitId: string;
  label: string; // 業務端「12/1 拜訪」;主管端「王大明・12/1」
}

export interface Line {
  text: string;
  refs: Ref[];
}

export interface DocSection {
  title: string;
  lines: Line[];
}

/** 確認修改卡片的一列 */
export interface ConfirmItem {
  id: string;
  visitId: string;
  path: string; // 改哪個欄位,例:cat.c2.<id>、ans.<questionId>、todo.<id>
  label: string; // 摘要・採購需求與進展
  before: string;
  after: string;
  highlight: string; // 新的值(畫面上用橘色標出)
  oldValue?: string; // 原本的值(例:50 萬)
  checked: boolean;
}

export interface ConfirmGroup {
  visitId: string;
  label: string; // 12/1 宏昇塑膠(已入庫)
  items: ConfirmItem[];
}

export type Block =
  | { kind: 'text'; text: string; tone?: 'muted' | 'warn' }
  | { kind: 'lines'; title?: string; lines: Line[]; refs: Ref[] }
  | { kind: 'customers'; items: { customerId: string; name: string; reason: string; refs: Ref[] }[] }
  | { kind: 'doc'; title: string; sections: DocSection[]; filename: string; text: string }
  | { kind: 'file'; filename: string; summary: string; warn?: string; url: string }
  | { kind: 'confirm'; id: string; title: string; note?: string; groups: ConfirmGroup[]; status: 'pending' | 'applied' | 'cancelled' }
  | { kind: 'choices'; options: Choice[] };

/** 可點的選項(客戶有好幾家同名、金額不只一個時讓使用者點選) */
export interface Choice {
  label: string;
  /** 點了以後補進上一個要求的欄位 */
  patch?: Partial<Intent> & { customerIds?: string[] };
  /** 或者直接當成一句新的問題送出 */
  send?: string;
}

export interface ChatMsg {
  id: string;
  role: 'user' | 'assistant';
  text?: string;
  blocks?: Block[];
  pending?: boolean;
  progress?: string;
  error?: boolean;
  at: string;
}

export type IntentKind = 'ask' | 'find_customers' | 'weekly' | 'export_text' | 'export_files' | 'correct' | 'help' | 'other';

export type ContentKey =
  | 'supplement_text'
  | 'supplement_voice'
  | 'summary'
  | 'answers'
  | 'todos'
  | 'transcript'
  | 'purpose'
  | 'needs'
  | 'factory'
  | 'contacts'
  | 'competitors'
  | 'concerns'
  | 'next_steps'
  | 'report';

export type FileKey = 'audio' | 'photo' | 'file' | 'report';

/** 語言模型理解後的要求(客戶、日期由程式再確認) */
export interface Intent {
  intent: IntentKind;
  customers: string[];
  sales: string[];
  date: string;
  topic: string;
  contents: ContentKey[];
  files: FileKey[];
  field: string;
  old_value: string;
  new_value: string;
  team: boolean;
}

export interface LlmLine {
  text: string;
  refs: string[]; // V1、V2…
}

export interface AssistantLlm {
  mock: boolean;
  intent(message: string, history: { role: string; text: string }[], isAdmin: boolean, onProgress: (m: string) => void): Promise<Intent>;
  answer(question: string, context: string, onProgress: (m: string) => void, label?: string): Promise<{ found: boolean; lines: LlmLine[] }>;
  merge(question: string, lines: LlmLine[], onProgress: (m: string) => void): Promise<{ found: boolean; lines: LlmLine[] }>;
  weekly(period: string, context: string, onProgress: (m: string) => void, label?: string): Promise<Record<'highlights' | 'concerns' | 'competitors' | 'followups', LlmLine[]>>;
  screen(question: string, context: string, onProgress: (m: string) => void, label?: string): Promise<{ matches: { customer: string; reason: string; refs: string[] }[] }>;
}
