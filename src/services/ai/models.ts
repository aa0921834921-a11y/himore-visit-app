import type { AiTask, Visit } from '../../types';
import type { IconName } from '../../assets';
import type { ServerHealth } from './remote';

// AI 模型分工:處理中畫面用來顯示「現在是哪個模型在做什麼」。
// 模型名稱優先用 AI 伺服器 /health 回報的實際設定;還沒取得時用預設值。

let health: ServerHealth | null = null;
export function setModelHealth(h: ServerHealth | null) {
  health = h;
}

/** Ollama / HuggingFace 的模型代號轉成好讀的名稱 */
function pretty(tag: string): string {
  const t = tag.split('/').pop() || tag;
  const m = /^qwen([\d.]+)(vl)?:(\d+)b/i.exec(t);
  if (m) return `Qwen${m[1]}${m[2] ? '-VL' : ''} ${m[3]}B`;
  if (/breeze-asr-25/i.test(t)) return 'Breeze ASR 25';
  return t;
}

export interface TaskInfo {
  task: AiTask;
  icon: IconName;
  label: string; // 做什麼
  model: string; // 用什麼模型
  maker: string; // 開發者/特色
}

export function taskInfo(task: AiTask): TaskInfo {
  switch (task) {
    case 'asr':
      return { task, icon: 'mic', label: '語音轉文字', model: pretty(health?.asr_model || 'Breeze-ASR-25'), maker: '聯發科 MediaTek Research・台灣中文與中英夾雜' };
    case 'diar':
      return { task, icon: 'users', label: '分辨說話者', model: 'pyannote 3.1', maker: '區分業務與客戶各說了什麼' };
    case 'vision':
      return { task, icon: 'photo', label: '照片辨識', model: pretty(health?.vision_model || 'qwen2.5vl:7b'), maker: '阿里巴巴 Qwen・讀出照片、型錄、名片上的文字' };
    case 'doc':
      return { task, icon: 'attach', label: '文件讀取', model: 'PyMuPDF・python-docx', maker: '擷取 PDF／Word 文字;掃描頁交給視覺模型' };
    case 'llm':
      return { task, icon: 'ai', label: '整理重點・題庫比對', model: pretty(health?.llm_model || 'qwen2.5:7b'), maker: '阿里巴巴 Qwen・七大分類、題目回覆、待辦建議' };
  }
}

const isImage = (mime?: string, name?: string) => (mime || '').startsWith('image/') || /\.(jpe?g|png|webp|heic|bmp)$/i.test(name || '');

/** 這筆拜訪會用到哪些模型(依內容判斷:有錄音、有照片、有文件…) */
export function visitTasks(v: Visit): AiTask[] {
  const r = v.raw;
  const tasks: AiTask[] = [];
  const recording = v.source === 'recording' && !!(r.audioParts?.length || r.audioUri);
  const spoken = recording || (v.source === 'dictation' && (!!r.audioUri || !!r.dictation?.some((d) => d.audioUri))) || !!r.supplements?.some((s) => s.audioUri);
  if (spoken) tasks.push('asr');
  if (recording && health?.diarization !== false) tasks.push('diar');
  const atts = r.attachments || [];
  if (atts.some((a) => a.kind === 'photo' || isImage(a.mimeType, a.name))) tasks.push('vision');
  if (atts.some((a) => !(a.kind === 'photo' || isImage(a.mimeType, a.name)))) tasks.push('doc');
  tasks.push('llm');
  return tasks;
}

/** 附件該由哪個模型處理 */
export function attachmentTask(a: { kind: string; mimeType?: string; name: string }): AiTask {
  return a.kind === 'photo' || isImage(a.mimeType, a.name) ? 'vision' : 'doc';
}
