import type { AppState, CategoryKey, Customer, InfoStatus, OptionKey, ProfileField, UpdateTarget } from '../types';
import { DEFAULT_SETTINGS } from './seed';
// 注意:CUSTOMER_TYPES / INDUSTRIES / MACHINE_BRAND_GROUPS 宣告在 OPTION_META 前面

// 選項清單與分類定義。哈鏌提供正式清單前先用暫定值,主管可在後台「系統設定 → 客戶資料選項」修改。

/** 客戶類型(哈鏌正式分類) */
export const CUSTOMER_TYPES = [
  '終端用戶-射出成型廠',
  '射出機製造商',
  '螺桿、料管製造商',
  '模具廠',
  '周邊設備商(乾燥機/冰水機/粉碎機/輸送)',
  '自動化整合商、工程公司',
  '代理商',
  '貿易商',
  '原料、色母供應商',
  '其他',
];

/** 所屬產業(哈鏌正式分類,代碼 A–X) */
export const INDUSTRIES = [
  'A-電腦與通訊設備、電機',
  'B-醫療用品',
  'C-汽車零配件',
  'D-光學相關零配件',
  'E-化妝品',
  'F-免洗用品',
  'G-塑膠五金、包裝',
  'H-金屬粉末射出',
  'I-運動、育教文具用品',
  'J-其他代工',
  'K-無人機、航太業',
  'L-AI產業',
  'N-食品容器、包材',
  'O-家電、家庭用品',
  'P-建材、管材',
  'Q-玩具、寵物用品',
  'R-自行車、機車零件',
  'S-半導體、電子載具',
  'T-製鞋(射出鞋底)',
  'U-物流棧板、周轉箱',
  'V-電動車、綠能',
  'W-農業、園藝',
  'X-不適用(非射出成型業)',
];

/** 射出機廠牌分組(哈鏌提供) */
export const MACHINE_BRAND_GROUPS: { title: string; brands: string[] }[] = [
  { title: '台系', brands: ['富強鑫', '台中精機', '全立發', '百塑', '震雄', '超群', '琮偉', '樺欽', '鏈發'] },
  { title: '日系', brands: ['住友', '有信', '日精', '日鋼', 'TOYO', '東芝', '發那科'] },
  { title: '歐系', brands: ['ARBURG', 'ENGEL', '蘇比克'] },
  { title: '陸系', brands: ['海天'] },
];

/** 把廠牌清單依分組排好;後台自行新增、不在分組裡的廠牌放到「其他」 */
export function groupBrands(list: string[]): { title: string; brands: string[] }[] {
  const known = new Set(MACHINE_BRAND_GROUPS.flatMap((g) => g.brands));
  const groups = MACHINE_BRAND_GROUPS.map((g) => ({ title: g.title, brands: g.brands.filter((b) => list.includes(b)) }));
  const others = list.filter((b) => !known.has(b));
  return [...groups, ...(others.length ? [{ title: '其他', brands: others }] : [])].filter((g) => g.brands.length);
}

export const OPTION_META: Record<OptionKey | 'industries' | 'categories', { label: string; hint: string; defaults: string[] }> = {
  categories: { label: '客戶狀態', hint: '客戶管理用來篩選的狀態', defaults: DEFAULT_SETTINGS.customerCategories || [] },
  customerTypes: { label: '客戶類型', hint: '可複選(哈鏌正式分類)', defaults: CUSTOMER_TYPES },
  industries: { label: '所屬產業', hint: '可複選(哈鏌正式分類 A–X)', defaults: INDUSTRIES },
  products: { label: '射出產品', hint: '品項多,客戶資料改為自行輸入;此清單僅供 AI 辨識參考', defaults: ['家電零件', '汽車零件', '3C 電子零件', '醫療耗材', '包裝容器', '日用品', '工業零件', '光學零件', '玩具'] },
  identities: { label: '客戶身分', hint: '可複選', defaults: ['品牌廠', '代工廠(OEM/ODM)', '模具廠', '貿易商', '終端使用者'] },
  moldInjection: { label: '模具與射出', hint: '可複選', defaults: ['自有模具廠', '模具外包', '自行射出', '射出外包'] },
  markets: { label: '產品應用市場', hint: '可複選', defaults: ['家電', '汽車', '3C 電子', '醫療', '包裝', '建材', '工業設備', '消費品'] },
  employeeScales: { label: '員工規模', hint: '單選', defaults: ['未知', '50 人以下', '50–199 人', '200–499 人', '500 人以上'] },
  contactRoles: { label: '聯絡人角色', hint: '聯絡人在採購決策中的角色', defaults: ['決策者', '採購窗口', '技術評估', '使用單位', '影響者', '未確認'] },
  machineBrands: { label: '射出機廠牌', hint: '新增射出機時可直接點選;依台系/日系/歐系/陸系分組顯示', defaults: MACHINE_BRAND_GROUPS.flatMap((g) => g.brands) },
  automationProcesses: { label: '已自動化製程', hint: '產線自動化程度的勾選項目', defaults: ['取件', '剪料頭/修邊', '檢測(含模內監視)', '秤重', '雷射標記', '搬運/供料', '組裝', '包裝/堆疊'] },
};

export function optionsOf(s: AppState, key: OptionKey | 'industries' | 'categories'): string[] {
  if (key === 'industries') return s.settings.industryOptions || OPTION_META.industries.defaults;
  if (key === 'categories') return s.settings.customerCategories || OPTION_META.categories.defaults;
  return s.settings.options?.[key] || OPTION_META[key].defaults;
}

export const AUTOMATION_LEVELS = ['傳統人工', '半自動化', '全自動化'] as const;

/** 七大資訊分類(哈鏌「拜訪摘要」) */
export const CATEGORIES: { key: CategoryKey; title: string; aspects: string; extra: string }[] = [
  { key: 'c1', title: '拜訪目的與結果', aspects: '拜訪目的、方式、成果、新取得資訊、未成果原因', extra: '' },
  { key: 'c2', title: '採購需求與進展', aspects: '產品/規格、數量、預算、時程、採購階段', extra: '使用情境、需求原因、採購條件' },
  { key: 'c3', title: '工廠現況與計畫', aspects: '射出機廠牌/噸數/數量、生產產品、擴廠/汰換', extra: '自動化現況、周邊設備、設備問題' },
  { key: 'c4', title: '接洽人與決策資訊', aspects: '姓名、職稱、部門、評估/採購/決策角色', extra: '對方案的態度、其他需參與的人' },
  { key: 'c5', title: '競品與市場資訊', aspects: '供應商、比較品牌、使用評價、市場消息', extra: '消息來源、涉及對象、發生時間' },
  { key: 'c6', title: '客戶考量與偏好', aspects: '價格、品質、交期、整合疑慮、服務期待', extra: '考量優先順序、具體接受條件' },
  { key: 'c7', title: '後續行動與待確認', aspects: '下一步、負責人、期限、待釐清內容', extra: '我方承諾、客戶承諾、預計回覆時間' },
];

export const INFO_STATUS_LABEL: Record<InfoStatus, string> = { explicit: '明確表示', possible: '可能', pending: '待確認' };
export const TARGET_LABEL: Record<UpdateTarget, string> = { company: '公司', factory: '工廠', contact: '聯絡人', preference: '偏好' };

/** 一般拜訪資訊的類型 */
export const GENERAL_NOTES = ['未遇窗口', '對方無暇訪談', '暫無新增資訊', '其他接洽情況'];

export const FIELD_LABEL: Record<ProfileField, string> = {
  principal: '公司負責人',
  phone: '公司電話',
  address: '地址',
  website: '網址',
  customerTypes: '客戶類型',
  industries: '所屬產業',
  products: '射出產品',
  markets: '產品應用市場',
  employeeScale: '員工規模',
  machine: '射出機',
  automationLevel: '產線自動化程度',
  automationProcess: '已自動化製程',
  contact: '聯絡人',
};

export function addressOf(c?: Customer): string {
  if (!c) return '';
  const a = c.addr;
  const joined = a ? [a.city, a.district, a.street].filter(Boolean).join('') : '';
  return joined || c.address || '';
}

export function machinesText(c?: Customer): string {
  const ms = c?.machines || [];
  return ms.map((m) => [m.brand, m.tonnage ? `${m.tonnage} 噸` : '', m.qty ? `${m.qty} 台` : ''].filter(Boolean).join(' ')).join('、');
}

export function machineCount(c?: Customer): number {
  return (c?.machines || []).reduce((n, m) => n + (m.qty || 0), 0);
}

// ── AI 建議值對照到哈鏌正式分類 ──────────────────────────────
// AI 有時會回一般說法(例:「家電」「汽車零件」「模具廠」),這裡換成正式選項(例:「O-家電、家庭用品」)。
// 對不到就回傳 undefined,該筆建議會被略過,避免把非正式分類寫進客戶檔案。

const INDUSTRY_WORDS: [RegExp, string][] = [
  [/電腦|通訊|網通|伺服器|電機|馬達|連接器|3C/i, 'A'],
  [/醫療|醫材|針筒|點滴|檢驗耗材/, 'B'],
  [/汽車|車燈|車用|保險桿|車零/, 'C'],
  [/光學|鏡頭|鏡片|導光/, 'D'],
  [/化妝|美妝|保養品|瓶蓋.*化妝/, 'E'],
  [/免洗|拋棄式|一次性餐具/, 'F'],
  [/塑膠五金|五金|包裝(?!.*食品)|瓶蓋|蓋子/, 'G'],
  [/金屬粉末|MIM/i, 'H'],
  [/運動|育樂|教具|文具/, 'I'],
  [/代工|OEM|ODM/i, 'J'],
  [/無人機|航太|航空/, 'K'],
  [/\bAI\b|人工智慧|AI 產業/i, 'L'],
  [/食品|餐盒|飲料杯|食品容器|包材/, 'N'],
  [/家電|家庭用品|家用|廚具|日用品/, 'O'],
  [/建材|管材|水管|管件/, 'P'],
  [/玩具|寵物/, 'Q'],
  [/自行車|腳踏車|機車|單車/, 'R'],
  [/半導體|晶圓|載具|電子載具|IC 托盤|托盤/, 'S'],
  [/製鞋|鞋底|鞋/, 'T'],
  [/物流|棧板|周轉箱|籃子/, 'U'],
  [/電動車|綠能|太陽能|儲能|充電樁/, 'V'],
  [/農業|園藝|花盆/, 'W'],
  [/非射出|不適用/, 'X'],
];

/** 把 AI 給的產業說法換成 A–X 正式分類;已是代碼開頭(例:「O」「O-家電」)直接對應 */
export function toIndustry(v: string): string | undefined {
  const t = v.trim();
  const code = t.match(/^([A-X])(?:$|[\s\-－–、:：.])/)?.[1];
  if (code) return INDUSTRIES.find((x) => x.startsWith(code + '-'));
  const exact = INDUSTRIES.find((x) => x === t || x.slice(2) === t);
  if (exact) return exact;
  const hit = INDUSTRY_WORDS.find(([re]) => re.test(t));
  return hit ? INDUSTRIES.find((x) => x.startsWith(hit[1] + '-')) : undefined;
}

const CUSTOMER_TYPE_WORDS: [RegExp, number][] = [
  [/射出機(製造|廠商|原廠)/, 1],
  [/螺桿|料管/, 2],
  [/周邊|乾燥機|冰水機|粉碎機|輸送|除濕/, 4],
  [/自動化|整合商|系統整合|工程公司|SI\b/i, 5],
  [/代理/, 6],
  [/貿易/, 7],
  [/原料|色母|塑料供應|樹脂/, 8],
  [/模具/, 3],
  [/射出(成型)?(廠|工廠)|成型廠|終端|射出加工|代工廠|品牌廠|直接客戶/, 0],
];

/** 把 AI 給的客戶類型說法換成 10 類正式分類 */
export function toCustomerType(v: string): string | undefined {
  const t = v.trim();
  const num = t.match(/^(\d{1,2})(?:$|[\s.、．])/)?.[1];
  if (num && Number(num) >= 1 && Number(num) <= CUSTOMER_TYPES.length) return CUSTOMER_TYPES[Number(num) - 1];
  const exact = CUSTOMER_TYPES.find((x) => x === t);
  if (exact) return exact;
  const hit = CUSTOMER_TYPE_WORDS.find(([re]) => re.test(t));
  return hit ? CUSTOMER_TYPES[hit[1]] : t === '其他' ? '其他' : undefined;
}

/** 整理 AI 的客戶檔案更新建議:產業、客戶類型換成正式分類;對不到或客戶已有的就略過 */
export function normalizeProfileUpdates<T extends { field: string; value: string }>(list: T[], customer?: Customer): T[] {
  const out: T[] = [];
  for (const u of list) {
    let value = u.value;
    if (u.field === 'industries') {
      const v = toIndustry(u.value);
      if (!v || (customer?.industries || []).includes(v)) continue;
      value = v;
    } else if (u.field === 'customerTypes') {
      const v = toCustomerType(u.value);
      if (!v || (customer?.customerTypes || []).includes(v)) continue;
      value = v;
    }
    if (out.some((x) => x.field === u.field && x.value === value)) continue;
    out.push({ ...u, value });
  }
  return out;
}
