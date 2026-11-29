import type { AppState, Customer, Preference, Question, QuestionSet, Schedule, Settings, Todo, User, Visit } from '../types';
import { addDays, ymd } from '../lib/util';

// 示範資料:依「介面文案表」的統一範例(王大明、宏昇/聯貿/明耀),日期改為相對今天,畫面上的「今日拜訪」才會是今天。
// 所有公司、人名與數字均為虛構,正式導入時由管理者在後台匯入真實資料。

export const DEFAULT_CONSENT_TEXT = '為確保拜訪紀錄完整,本次拜訪將進行錄音,內容僅供公司內部整理與記錄使用。請先向客戶說明並取得同意。';

export const DEFAULT_SETTINGS: Settings = {
  retentionDays: 90,
  consentVersion: 'v1',
  consentText: DEFAULT_CONSENT_TEXT,
  glossary: ['GT 系列', 'AT 系列', 'ST 系列', '取出機', '射出機', '噸數', '模具'],
  aiTermsConfirmed: false,
  trialAccountCap: 12,
  demoMode: true,
  simulateFailureNext: false,
  notifyEnabled: true,
  uploadOnWifiOnly: false,
  industryOptions: ['塑膠射出成型', '精密射出', '汽車零件', '家電零件', '3C 電子', '醫療器材', '包裝容器', '模具製造', '其他'],
  customerCategories: ['潛在客戶', '新客戶', '既有客戶', '重點客戶', '經銷商'],
  integration: { enabled: false, kind: 'webhook', name: 'ERP / CRM(待決定)', url: '', authHeader: '', trigger: 'on_review' },
};

function iso(d: Date, hh: number, mm: number): string {
  const x = new Date(d);
  x.setHours(hh, mm, 0, 0);
  return x.toISOString();
}

function visitCode(d: Date, seq: number): string {
  const y = String(d.getFullYear()).slice(2);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `V${y}${m}${day}-${String(seq).padStart(3, '0')}`;
}

export function buildSeed(): AppState {
  const now = new Date();
  const today = ymd(now);
  const created = addDays(now, -60).toISOString();

  const users: User[] = [
    { id: 'u_wang', account: 'wang', password: '1234', name: '王大明', team: '業務一組', role: 'sales', active: true, createdAt: created },
    { id: 'u_lin', account: 'lin', password: '1234', name: '林志偉', team: '業務二組', role: 'sales', active: true, createdAt: created },
    { id: 'u_chen', account: 'admin', password: '1234', name: '陳美玲', team: '業務管理', role: 'admin', active: true, createdAt: created },
  ];

  const customers: Customer[] = [
    {
      id: 'c_hs',
      code: 'C100328',
      name: '宏昇塑膠有限公司',
      category: '重點客戶',
      taxId: '24561238',
      principal: '林宏昇',
      phone: '04-2350-1234',
      addr: { city: '台中市', district: '西屯區', street: '工業區三十六路 12 號' },
      website: 'https://www.hs-plastic.example',
      customerTypes: ['直接客戶'],
      industries: ['塑膠射出成型', '家電零件'],
      products: ['家電零件'],
      identities: ['代工廠(OEM/ODM)'],
      moldInjection: ['模具外包', '自行射出'],
      markets: ['家電'],
      employeeScale: '200–499 人',
      evaluatingSeries: 'GT 系列',
      machines: [{ id: 'm_hs1', brand: '海天', tonnage: '350', qty: 6 }],
      automation: { level: '半自動化', processes: ['取件', '剪料頭/修邊'] },
      fieldSources: { machines: { visitId: 'v_hs_1', at: addDays(now, -7).toISOString(), by: 'u_wang', quote: '目前使用 350 噸射出機,共 6 台。' } },
      ownerId: 'u_wang',
      contacts: [
        { id: 'ct_1', name: '張經理', title: '採購經理', department: '採購部', phone: '04-2350-1234 #21', email: 'chang@hs-plastic.example', decisionRole: '採購窗口', note: '偏好 Email 聯繫,上午較好約' },
        { id: 'ct_2', name: '李廠長', title: '廠長', department: '製造部', decisionRole: '決策者' },
      ],
      createdAt: created,
    },
  ];

  // 題庫:只放哈鏌提供的「初次拜訪公版題庫」Q1–Q6;主管可在後台自行新增題目與模板
  const qs: [string, string, string, string][] = [
    ['Q1', '今天與誰見面?主要談了什麼?', '拜訪概況', '姓名、職稱、角色、拜訪目的與結果'],
    ['Q2', '客戶主要做什麼產品?', '客戶背景', '生產產品、所屬產業、應用市場'],
    ['Q3', '工廠目前有哪些設備?', '設備現況', '射出機廠牌/噸數/數量,以及周邊、自動化現況'],
    ['Q4', '現在有什麼困擾或未來計畫?', '需求與計畫', '生產問題、增購、汰換、擴廠;有需求再追規格、數量、時程'],
    ['Q5', '設備由誰評估與決定?最在意什麼?', '決策與考量', '採購決策流程,以及價格、品質、交期、服務等考量'],
    ['Q6', '這次談完,下一步是什麼?', '後續行動', '雙方承諾、負責人、預計回覆時間;沒有安排也可記錄'],
  ];
  const questions: Question[] = qs.map(([code, text, category, hint]) => ({ id: `q_${code.toLowerCase()}`, code, text, category, hint: hint || undefined, active: true }));
  const q = (code: string) => `q_${code.toLowerCase()}`;

  const questionSets: QuestionSet[] = [
    {
      id: 'qs_new',
      name: '初次拜訪公版題庫(Q1–Q6)',
      active: true,
      scope: 'template',
      defaultFirstVisit: true,
      note: '第一次拜訪:先了解見面對象、產品、設備、困擾與決策方式,談完確認下一步。未問到或只取得部分的題目,第二次拜訪前會自動提示補問。',
      items: ['Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q6'].map((c) => ({ questionId: q(c), required: true })),
    },
  ];

  const schedules: Schedule[] = [
    {
      id: 's_1',
      date: today,
      time: '09:30',
      salesId: 'u_wang',
      customerId: 'c_hs',
      visitType: '複訪',
      questionSetId: 'qs_new',
      purpose: '回覆 GT 系列報價並確認交期',
      note: '確認 8 台交期',
      createdBy: 'u_chen',
      createdAt: created,
    },
  ];

  const sum = (keyPoints: string, needs: string, competitors: string, objections: string, nextSteps: string, ids: Record<string, string[]> = {}) => ({
    keyPoints: { text: keyPoints, sourceSegmentIds: ids.k || [] },
    needs: { text: needs, sourceSegmentIds: ids.n || [] },
    competitors: { text: competitors, sourceSegmentIds: ids.c || [] },
    objections: { text: objections, sourceSegmentIds: ids.o || [] },
    nextSteps: { text: nextSteps, sourceSegmentIds: ids.x || [] },
  });
  const ci = (
    id: string,
    text: string,
    ids: string[],
    extra: Partial<{ aspect: string; status: 'explicit' | 'possible' | 'pending'; infoTime: string; target: 'company' | 'factory' | 'contact' | 'preference'; mentionedBy: string }> = {},
  ) => ({
    id,
    text,
    sourceSegmentIds: ids,
    status: extra.status || ('explicit' as const),
    aspect: extra.aspect,
    infoTime: extra.infoTime,
    target: extra.target,
    mentionedBy: extra.mentionedBy,
  });

  // 宏昇:7 天前已入庫的有效拜訪
  const d1 = addDays(now, -7);
  const hsVisit: Visit = {
    id: 'v_hs_1',
    code: visitCode(d1, 1),
    customerId: 'c_hs',
    salesId: 'u_wang',
    visitAt: iso(d1, 14, 30),
    visitType: '初次',
    questionSetId: 'qs_new',
    source: 'dictation',
    status: 'confirmed',
    upload: 'done',
    stage: 5,
    editCount: 2,
    raw: {
      segments: [
        { id: 'sg1', source: 'dictation', text: '這次拜訪見了張經理和李廠長,主要是了解宏昇的設備現況與擴線計畫。' },
        { id: 'sg2', source: 'dictation', text: '宏昇主要做家電零件,目前使用海天 350 噸射出機,共 6 台,取件和剪料頭已經自動化。' },
        { id: 'sg3', source: 'dictation', text: '客戶在評估 GT 系列取出機,預計導入 8 台,希望 12 月前完成。' },
        { id: 'sg4', source: 'dictation', text: '客戶希望縮短取出時間,擔心與既有機台整合的問題。' },
        { id: 'sg5', source: 'dictation', text: '客戶也有在比較日系廠牌的方案。採購由張經理與李廠長共同決定。' },
        { id: 'sg6', source: 'dictation', text: '客戶表示不想再比價,重視穩定品質與售後支援。下週提供 GT 系列報價。' },
      ],
    },
    ai: {
      mock: true,
      visitKind: 'effective',
      purpose: '了解設備現況與擴線計畫',
      answers: [
        { questionId: q('Q1'), required: true, status: 'answered', answer: '張經理、李廠長;了解設備現況與擴線計畫', sourceSegmentIds: ['sg1'] },
        { questionId: q('Q2'), required: true, status: 'partial', answer: '家電零件', missing: '應用市場', sourceSegmentIds: ['sg2'] },
        { questionId: q('Q3'), required: true, status: 'answered', answer: '海天 350 噸射出機 6 台;取件、剪料頭已自動化', sourceSegmentIds: ['sg2'] },
        { questionId: q('Q4'), required: true, status: 'answered', answer: '縮短取出時間;評估導入 GT 系列 8 台,12 月前', sourceSegmentIds: ['sg3', 'sg4'] },
        { questionId: q('Q5'), required: true, status: 'answered', answer: '張經理與李廠長共同決定;重視穩定品質與售後', sourceSegmentIds: ['sg5', 'sg6'] },
        { questionId: q('Q6'), required: true, status: 'answered', answer: '下週提供 GT 系列報價', sourceSegmentIds: ['sg6'] },
      ],
      summary: sum(
        '評估導入 GT 系列,目前使用 350 噸射出機,預計導入 8 台,希望 12 月前完成。',
        '縮短取出時間。',
        '同時比較日系廠牌方案。',
        '擔心與既有機台整合。',
        '提供 GT 系列 350 噸報價;確認 8 台交期;回覆模具搭配方案。',
        { k: ['sg2', 'sg3'], n: ['sg4'], c: ['sg5'], o: ['sg4'] },
      ),
      categories: {
        c1: [ci('h11', '了解設備現況與擴線計畫;取得設備清單與導入需求', ['sg1'], { aspect: '目的與成果' })],
        c2: [ci('h21', '評估 GT 系列取出機 8 台,希望 12 月前完成', ['sg3'], { aspect: '產品/數量/時程', infoTime: '12 月前' }), ci('h22', '希望縮短取出時間', ['sg4'], { aspect: '需求原因' })],
        c3: [ci('h31', '海天 350 噸射出機 6 台;主要生產家電零件', ['sg2'], { aspect: '射出機/生產產品', target: 'factory' }), ci('h32', '取件、剪料頭已自動化', ['sg2'], { aspect: '自動化現況', target: 'factory' })],
        c4: [ci('h41', '張經理(採購)與李廠長共同決定', ['sg5'], { aspect: '決策角色', target: 'contact' })],
        c5: [ci('h51', '同時比較日系廠牌方案', ['sg5'], { aspect: '比較品牌' })],
        c6: [ci('h61', '不想再比價,重視穩定品質與售後支援', ['sg6'], { aspect: '考量優先順序', target: 'preference' }), ci('h62', '擔心與既有機台整合', ['sg4'], { aspect: '整合疑慮' })],
        c7: [ci('h71', '下週提供 GT 系列報價', ['sg6'], { aspect: '我方承諾', infoTime: '下週' })],
      },
      facts: [
        { id: 'f1', kind: 'model', text: 'GT 系列', sourceSegmentId: 'sg3', viewed: true },
        { id: 'f2', kind: 'tonnage', text: '350 噸', sourceSegmentId: 'sg2', viewed: true },
        { id: 'f3', kind: 'quantity', text: '8 台', sourceSegmentId: 'sg3', viewed: true },
        { id: 'f4', kind: 'date', text: '12 月前', sourceSegmentId: 'sg3', viewed: true },
      ],
      uncertainties: [],
      prefs: [],
      todos: [],
      generatedAt: iso(d1, 15, 0),
    },
    confirmedAt: iso(d1, 18, 40),
    confirmedBy: 'u_wang',
    createdAt: iso(d1, 14, 30),
    updatedAt: iso(d1, 18, 40),
  };

  const preferences: Preference[] = [
    {
      id: 'p1',
      customerId: 'c_hs',
      type: 'avoid',
      content: '避免以低價作為主要說明',
      target: 'customer',
      targetName: '宏昇塑膠',
      sensitivity: 'normal',
      sourceVisitId: 'v_hs_1',
      sourceText: '客戶表示不想再比價,重視穩定品質與售後支援。',
      createdAt: iso(d1, 18, 40),
    },
    { id: 'p2', customerId: 'c_hs', type: 'avoid', content: '對交期與變更需求較敏感', target: 'customer', targetName: '宏昇塑膠', sensitivity: 'normal', sourceVisitId: 'v_hs_1', createdAt: iso(d1, 18, 40) },
    { id: 'p3', customerId: 'c_hs', type: 'preference', content: '重視穩定品質與售後支援', target: 'customer', targetName: '宏昇塑膠', sensitivity: 'normal', sourceVisitId: 'v_hs_1', createdAt: iso(d1, 18, 40) },
  ];

  const todos: Todo[] = [
    { id: 't1', customerId: 'c_hs', visitId: 'v_hs_1', content: '提供 GT 系列 350 噸報價', ownerId: 'u_wang', due: ymd(addDays(now, 6)), done: false, createdAt: iso(d1, 18, 40) },
    { id: 't2', customerId: 'c_hs', visitId: 'v_hs_1', content: '確認 8 台交期', ownerId: 'u_wang', due: today, done: false, createdAt: iso(d1, 18, 40) },
    { id: 't3', customerId: 'c_hs', visitId: 'v_hs_1', content: '回覆模具搭配方案', ownerId: 'u_wang', due: ymd(addDays(now, 3)), done: false, createdAt: iso(d1, 18, 40) },
  ];

  return {
    version: 1,
    sessionUserId: undefined,
    onboarded: false,
    users,
    customers,
    questions,
    questionSets,
    schedules,
    visits: [hsVisit],
    preferences,
    todos,
    audit: [],
    settings: { ...DEFAULT_SETTINGS },
    lastSyncAt: now.toISOString(),
    seedRev: 2,
  };
}
