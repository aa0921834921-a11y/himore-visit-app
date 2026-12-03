import type {
  AnswerItem,
  AnswerStatus,
  AppState,
  CategoryItem,
  CategoryKey,
  Customer,
  Insight,
  InsightKind,
  Preference,
  Question,
  QuestionSet,
  Schedule,
  Segment,
  Todo,
  Visit,
  VisitKind,
} from '../types';
import { addDays, pad, ymd } from '../lib/util';
import { buildSeed } from './seed';
import { getState, setState } from './store';
import { audit } from './actions';

/**
 * 專題 Demo 情境資料(後台「系統設定 → 示範與測試 → 載入專題 Demo 資料」)
 * - 8 家虛構客戶(王大明 5 家、林志偉 3 家)、過去兩週 10 筆已入庫的拜訪紀錄、這週的行程與待辦
 * - 日期全部以「載入當天」往前/往後推算,哪一天錄影都對得上
 * - 編號固定(dm_ 開頭),重複載入只會把示範資料更新成今天的日期,不會刪除其他資料
 * - 有中央資料伺服器時,用管理者帳號載入後會自動同步給所有裝置
 * 錄影腳本(拜訪對話、AI 助理要問的問題)依這份資料設計,改內容時請一起改腳本
 */

type Cats = Partial<Record<CategoryKey, [string, string?, string?][]>>; // [內容, 子項目, 資訊時間]

interface VisitSpec {
  id: string;
  cust: string;
  sales: string;
  day: number; // 相對今天幾天
  time: string;
  type: '初次' | '複訪';
  set: string;
  purpose: string;
  cats: Cats;
  answers: [string, AnswerStatus, string, string?][]; // [題號, 狀態, 回覆, 還缺什麼]
  said: string[]; // 業務口述(逐字稿)
  insights?: [InsightKind, string][];
  todos?: [string, number, boolean?][]; // [內容, 到期(相對今天), 已完成]
  sups?: string[];
  kind?: VisitKind;
  general?: string[];
  byAdmin?: boolean; // 這次拜訪是主管安排的
}

export interface DemoResult {
  customers: number;
  visits: number;
  schedules: number;
  todos: number;
}

/** Demo 的三個角色:先用帳號找,找不到再用姓名找 */
export function demoUsers(): { wang?: string; lin?: string; admin?: string } {
  const us = getState().users.filter((u) => u.active !== false);
  const find = (acc: string, name: string) => (us.find((u) => u.account === acc) || us.find((u) => u.name === name))?.id;
  return { wang: find('wang', '王大明'), lin: find('lin', '林志偉'), admin: find('admin', '陳美玲') };
}

export function loadDemoScenario(): DemoResult {
  const s = getState();
  const seed = buildSeed();
  const now = new Date();
  // 以「工作天」往前/往後推(跳過六日),錄影那天是週幾都不會排到週末
  const d = (n: number) => {
    let x = new Date(now);
    let k = n;
    while (k !== 0) {
      x = addDays(x, k < 0 ? -1 : 1);
      if (x.getDay() !== 0 && x.getDay() !== 6) k += k < 0 ? 1 : -1;
    }
    return x;
  };
  const iso = (n: number, hm: string) => {
    const [h, m] = hm.split(':').map(Number);
    const x = d(n);
    x.setHours(h, m, 0, 0);
    return x.toISOString();
  };
  const md = (n: number) => `${d(n).getMonth() + 1}/${d(n).getDate()}`;
  const ids = demoUsers();
  if (!ids.wang || !ids.lin) throw new Error('找不到業務帳號 wang(王大明)或 lin(林志偉)。Demo 資料以這兩位業務為主角,請先到「帳號管理」建立這兩個帳號再載入。');
  const WANG = ids.wang;
  const LIN = ids.lin;
  const ADMIN = ids.admin || s.users.find((u) => u.role === 'admin')?.id || 'u_chen';

  // ---------- 題庫:補兩題複訪用的題目+「設備導入追蹤(複訪)」模板 ----------
  const qid = (code: string) => s.questions.find((q) => q.code === code)?.id || `q_${code.toLowerCase()}`;
  const newQs: Question[] = [];
  if (!s.questions.some((q) => q.code === 'Q7'))
    newQs.push({ id: 'q_q7', code: 'Q7', text: '目前取出機或周邊設備用哪個品牌?使用狀況如何?', category: '設備現況', hint: '品牌、台數、使用年數、常見問題', active: true });
  if (!s.questions.some((q) => q.code === 'Q8'))
    newQs.push({ id: 'q_q8', code: 'Q8', text: '預算範圍與預計導入時程?', category: '需求與計畫', hint: '預算(總額或每台)、預計下單與到機時間、是否分批', active: true });
  const FOLLOW = 'dm_qs_follow';
  const followSet: QuestionSet = {
    id: FOLLOW,
    name: '設備導入追蹤(複訪)',
    active: true,
    scope: 'template',
    note: '第二次以後的拜訪:確認困擾與計畫、決策流程、現有設備、預算與時程,談完約好下一步。',
    items: ['Q4', 'Q5', 'Q6', 'Q7', 'Q8'].map((c) => ({ questionId: qid(c), required: c !== 'Q8' })),
  };
  const FIRST = s.questionSets.find((x) => x.defaultFirstVisit)?.id || 'qs_new';

  // ---------- 客戶(虛構) ----------
  const created = iso(-90, '09:00');
  const hs = seed.customers.find((c) => c.id === 'c_hs') as Customer;
  const C = (id: string, code: string, name: string, ownerId: string, o: Partial<Customer>): Customer => ({
    id,
    code,
    name,
    ownerId,
    contacts: [],
    customerTypes: ['終端用戶-射出成型廠'],
    createdAt: created,
    ...o,
  });
  const ct = (id: string, name: string, title: string, department: string, decisionRole: string, note?: string) => ({ id, name, title, department, decisionRole, note });
  const customers: Customer[] = [
    { ...hs, ownerId: WANG, createdAt: created },
    C('dm_gy', 'C100411', '冠宇精密股份有限公司', WANG, {
      category: '既有客戶',
      phone: '02-2680-5521',
      addr: { city: '新北市', district: '樹林區', street: '保安街二段 88 號' },
      industries: ['A-電腦與通訊設備、電機'],
      products: ['3C 電子零件'],
      markets: ['3C 電子'],
      employeeScale: '200–499 人',
      evaluatingSeries: 'ST 系列',
      machines: [
        { id: 'dm_gy_m1', brand: '住友', tonnage: '180', qty: 10 },
        { id: 'dm_gy_m2', brand: '海天', tonnage: '250', qty: 4 },
      ],
      automation: { level: '半自動化', processes: ['取件', '檢測(含模內監視)'] },
      contacts: [ct('dm_gy_c1', '黃課長', '工程課長', '工程部', '技術評估'), ct('dm_gy_c2', '周經理', '採購經理', '採購部', '採購窗口', '週五下午較好約')],
    }),
    C('dm_tm', 'C100452', '泰銘汽車零件有限公司', WANG, {
      category: '重點客戶',
      phone: '03-483-7710',
      addr: { city: '桃園市', district: '觀音區', street: '工業三路 21 號' },
      industries: ['C-汽車零配件'],
      products: ['汽車零件'],
      markets: ['汽車'],
      employeeScale: '500 人以上',
      machines: [
        { id: 'dm_tm_m1', brand: '震雄', tonnage: '650', qty: 6 },
        { id: 'dm_tm_m2', brand: '震雄', tonnage: '1300', qty: 2 },
      ],
      automation: { level: '半自動化', processes: ['取件', '搬運/供料'] },
      contacts: [ct('dm_tm_c1', '鄭廠長', '廠長', '製造部', '決策者'), ct('dm_tm_c2', '許副理', '採購副理', '採購部', '採購窗口')],
    }),
    C('dm_sf', 'C100507', '沛康醫材股份有限公司', WANG, {
      category: '潛在客戶',
      phone: '03-597-2208',
      addr: { city: '新竹縣', district: '湖口鄉', street: '光復北路 6 號' },
      industries: ['B-醫療用品'],
      products: ['醫療耗材'],
      markets: ['醫療'],
      employeeScale: '50–199 人',
      machines: [{ id: 'dm_sf_m1', brand: '日精', tonnage: '110', qty: 12 }],
      automation: { level: '全自動化', processes: ['取件', '檢測(含模內監視)', '包裝/堆疊'] },
      contacts: [ct('dm_sf_c1', '蘇經理', '生產部經理', '生產部', '技術評估')],
    }),
    C('dm_jz', 'C100533', '金展日用品有限公司', WANG, {
      category: '新客戶',
      phone: '04-781-3306',
      addr: { city: '彰化縣', district: '鹿港鎮', street: '鹿工南四路 9 號' },
      industries: ['O-家電、家庭用品'],
      products: ['日用品'],
      markets: ['消費品'],
      employeeScale: '50–199 人',
      machines: [{ id: 'dm_jz_m1', brand: '海天', tonnage: '450', qty: 8 }],
      automation: { level: '傳統人工', processes: [] },
      contacts: [ct('dm_jz_c1', '吳特助', '總經理特助', '總經理室', '影響者')],
    }),
    C('dm_yx', 'C100389', '永鑫家電塑件股份有限公司', LIN, {
      category: '既有客戶',
      phone: '06-263-9918',
      addr: { city: '台南市', district: '安平區', street: '工業路 120 號' },
      industries: ['O-家電、家庭用品'],
      products: ['家電零件'],
      markets: ['家電'],
      employeeScale: '200–499 人',
      machines: [{ id: 'dm_yx_m1', brand: '海天', tonnage: '280', qty: 12 }],
      automation: { level: '半自動化', processes: ['取件'] },
      contacts: [ct('dm_yx_c1', '江經理', '採購經理', '採購部', '採購窗口'), ct('dm_yx_c2', '楊總', '總經理', '總經理室', '決策者')],
    }),
    C('dm_dl', 'C100478', '德霖工業股份有限公司', LIN, {
      category: '潛在客戶',
      phone: '07-622-4815',
      addr: { city: '高雄市', district: '岡山區', street: '本洲路 55 號' },
      industries: ['R-自行車、機車零件'],
      products: ['工業零件'],
      markets: ['汽車'],
      employeeScale: '50–199 人',
      machines: [{ id: 'dm_dl_m1', brand: '震雄', tonnage: '350', qty: 8 }],
      automation: { level: '傳統人工', processes: [] },
      contacts: [ct('dm_dl_c1', '劉董', '董事長', '董事長室', '決策者')],
    }),
    C('dm_hy', 'C100561', '和億包材有限公司', LIN, {
      category: '新客戶',
      phone: '06-656-2287',
      addr: { city: '台南市', district: '新營區', street: '民生路 300 號' },
      industries: ['N-食品容器、包材'],
      products: ['包裝容器'],
      markets: ['包裝'],
      employeeScale: '50–199 人',
      machines: [{ id: 'dm_hy_m1', brand: 'ENGEL', tonnage: '300', qty: 6 }],
      automation: { level: '半自動化', processes: ['取件', '包裝/堆疊'] },
      contacts: [ct('dm_hy_c1', '蔡課長', '生管課長', '生管課', '使用單位')],
    }),
  ];

  // ---------- 過去兩週的拜訪紀錄(都已入庫) ----------
  const specs: VisitSpec[] = [
    {
      id: 'dm_v_gy1',
      cust: 'dm_gy',
      sales: WANG,
      day: -9,
      time: '10:00',
      type: '複訪',
      set: FOLLOW,
      purpose: '了解 ST 系列試機需求',
      cats: {
        c1: [['與黃課長、周經理討論兩條產線的換線自動化,客戶同意安排試機', '目的與成果']],
        c2: [
          ['評估 ST 系列取出機 4 台,預算 120 萬以內', '產品/數量/預算'],
          ['希望 1 月中以前完成試機', '時程', '1 月中前'],
        ],
        c3: [['住友 180 噸 10 台、海天 250 噸 4 台;換線頻繁', '射出機']],
        c4: [['黃課長負責技術評估,周經理負責採購,總經理最後簽核', '決策角色']],
        c5: [['目前使用日系品牌舊款取出機,維修零件交期長', '使用評價']],
        c6: [['在意換線時間與教育訓練', '考量優先順序']],
        c7: [['安排 ST 系列試機一週', '我方承諾']],
      },
      answers: [
        ['Q4', 'answered', '換線頻繁,想導入 ST 系列 4 台縮短換線時間'],
        ['Q5', 'answered', '黃課長評估、周經理採購、總經理簽核;在意換線時間與教育訓練'],
        ['Q6', 'answered', '安排 ST 系列試機一週'],
        ['Q7', 'answered', '日系品牌舊款取出機,維修零件交期長'],
        ['Q8', 'partial', '預算 120 萬以內', '預計下單時間'],
      ],
      said: [
        '今天到冠宇見了黃課長和周經理,討論兩條產線換線自動化。',
        '他們有住友 180 噸 10 台、海天 250 噸 4 台,換線很頻繁。',
        '想評估 ST 系列 4 台,預算 120 萬以內,希望 1 月中前試機。',
        '目前用日系舊款取出機,零件交期很長。下一步安排試機一週。',
      ],
      todos: [['安排 ST 系列試機一週', -6, true]],
    },
    {
      id: 'dm_v_yx1',
      cust: 'dm_yx',
      sales: LIN,
      day: -7,
      time: '14:00',
      type: '複訪',
      set: FOLLOW,
      purpose: '新產線擴充需求確認',
      cats: {
        c1: [['與江經理確認新產線擴充需求與預算', '目的與成果']],
        c2: [
          ['新產線要增購取出機 4 台,預算約 200 萬', '數量/預算'],
          ['希望明年 2 月前到機', '時程', '明年 2 月前'],
        ],
        c3: [['海天 280 噸 12 台,新產線再加 4 台同型機', '射出機']],
        c5: [['某國產品牌報價比我們低約 15%', '比較品牌']],
        c6: [['價格是主要考量,希望可以分期付款', '價格']],
        c7: [['提供分期付款方案與正式報價', '我方承諾']],
      },
      answers: [
        ['Q4', 'answered', '新產線增購取出機 4 台'],
        ['Q5', 'partial', '江經理是採購窗口;最在意價格', '最終決策者'],
        ['Q6', 'answered', '提供分期付款方案與報價'],
        ['Q7', 'answered', '目前用國產品牌取出機,已使用 6 年'],
        ['Q8', 'answered', '預算約 200 萬,明年 2 月前到機'],
      ],
      said: ['到永鑫跟江經理談新產線,要加 4 台海天 280 噸,取出機也要 4 台。', '預算大概 200 萬,明年 2 月前要到機。', '國產品牌報價比我們低 15%,客戶希望能分期。', '我答應提供分期方案和正式報價。'],
      todos: [['提供分期付款方案與報價', -4, true]],
    },
    {
      id: 'dm_v_tm1',
      cust: 'dm_tm',
      sales: WANG,
      day: -4,
      time: '10:30',
      type: '初次',
      set: FIRST,
      purpose: '了解大型機汰換計畫',
      byAdmin: true,
      cats: {
        c1: [['與鄭廠長、許副理見面,了解大型機汰換計畫', '目的與成果']],
        c2: [
          ['明年 Q2 汰換 2 台 1300 噸舊機,需要大型取出機 2 台', '產品/數量/時程', '明年 Q2'],
          ['預算約 600 萬', '預算'],
        ],
        c3: [['震雄 650 噸 6 台、1300 噸 2 台;生產保險桿與內裝件', '射出機/生產產品']],
        c4: [['鄭廠長決定規格,許副理負責採購,總經理最後核准', '決策角色']],
        c5: [['也在評估歐系品牌,但對方交期要 6 個月', '比較品牌']],
        c6: [['最在意交期與售後,要求故障 4 小時內到場', '服務期待']],
        c7: [['提供大型機實績案例與報價', '我方承諾']],
      },
      answers: [
        ['Q1', 'answered', '鄭廠長、許副理;了解大型機汰換計畫'],
        ['Q2', 'answered', '汽車保險桿與內裝件;汽車市場'],
        ['Q3', 'answered', '震雄 650 噸 6 台、1300 噸 2 台;取件已自動化'],
        ['Q4', 'answered', '明年 Q2 汰換 2 台 1300 噸舊機,需要大型取出機 2 台'],
        ['Q5', 'answered', '鄭廠長決定規格、許副理採購、總經理核准;最在意交期與售後'],
        ['Q6', 'answered', '提供大型機實績案例與報價'],
      ],
      said: [
        '主管安排今天去泰銘,見到鄭廠長和許副理。',
        '明年 Q2 要汰換 2 台 1300 噸的舊機,需要大型取出機 2 台,預算大約 600 萬。',
        '他們也在看歐系品牌,但交期要 6 個月。最在意交期跟售後,要求 4 小時到場。',
        '我要提供大型機的實績案例和報價。',
      ],
      insights: [['opportunity', '大型機導入順利的話,另外 6 台 650 噸也有機會一起更新']],
      todos: [['提供泰銘大型機實績案例與報價', 2]],
    },
    {
      id: 'dm_v_sf1',
      cust: 'dm_sf',
      sales: WANG,
      day: -3,
      time: '14:00',
      type: '初次',
      set: FIRST,
      purpose: '初次拜訪,了解無塵室產線',
      cats: {
        c1: [['與蘇經理見面並參觀無塵室產線', '目的與成果']],
        c2: [['明年擴線 4 台,需要無塵室等級的取出機', '數量/時程', '明年']],
        c3: [['日精 110 噸全電式 12 台;無塵室等級 Class 10000', '射出機']],
        c4: [['蘇經理負責技術評估,採購與總經理決定', '決策角色']],
        c5: [['目前在評估日系品牌的無塵室機種', '比較品牌']],
        c6: [['在意潔淨度認證與低粉塵', '品質']],
        c7: [['提供無塵室規格書與認證資料', '我方承諾']],
      },
      answers: [
        ['Q1', 'answered', '蘇經理;參觀無塵室產線'],
        ['Q2', 'answered', '針筒、試管等醫療耗材'],
        ['Q3', 'answered', '日精 110 噸全電式 12 台,無塵室 Class 10000'],
        ['Q4', 'answered', '明年擴線 4 台,需要無塵室等級取出機'],
        ['Q5', 'partial', '蘇經理技術評估', '採購窗口與預算'],
        ['Q6', 'answered', '提供無塵室規格書與認證資料'],
      ],
      said: [
        '第一次去沛康醫材,蘇經理帶我看無塵室產線。',
        '他們有日精 110 噸全電式 12 台,明年擴線 4 台,要無塵室等級的取出機。',
        '在評估日系品牌,最在意潔淨度認證。',
        '我要提供無塵室規格書和認證資料。',
      ],
      todos: [['提供沛康無塵室規格書與認證資料', 1]],
    },
    {
      id: 'dm_v_dl1',
      cust: 'dm_dl',
      sales: LIN,
      day: -3,
      time: '10:00',
      type: '初次',
      set: FIRST,
      purpose: '初次拜訪,介紹自動化取出方案',
      byAdmin: true,
      cats: {
        c1: [['與劉董見面,介紹自動化取出方案', '目的與成果']],
        c2: [['明年汰換 3 台震雄 350 噸舊機,想從人工取件改成半自動', '汰換/需求', '明年']],
        c3: [['震雄 350 噸 8 台,目前全部人工取件', '射出機/自動化現況']],
        c4: [['劉董一人決定', '決策角色']],
        c6: [['希望操作簡單,老師傅也能上手', '考量優先順序']],
        c7: [['安排劉董參觀展示中心', '我方承諾']],
      },
      answers: [
        ['Q1', 'answered', '劉董;介紹自動化取出方案'],
        ['Q2', 'answered', '機車零件'],
        ['Q3', 'answered', '震雄 350 噸 8 台,人工取件'],
        ['Q4', 'answered', '明年汰換 3 台舊機,改成半自動'],
        ['Q5', 'answered', '劉董一人決定;希望操作簡單'],
        ['Q6', 'answered', '安排參觀展示中心'],
      ],
      said: ['主管安排我去德霖,見到劉董。', '他們有震雄 350 噸 8 台,現在都是人工取件,明年要汰換 3 台舊機。', '劉董希望操作簡單,老師傅也會用。', '下一步請劉董來展示中心參觀。'],
      todos: [['安排德霖劉董參觀展示中心', 3]],
    },
    {
      id: 'dm_v_jz1',
      cust: 'dm_jz',
      sales: WANG,
      day: -2,
      time: '16:00',
      type: '初次',
      set: FIRST,
      purpose: '初次拜訪',
      kind: 'general',
      general: ['未遇窗口'],
      cats: {
        c1: [['未遇到總經理,只見到吳特助,留下型錄', '未成果原因']],
        c3: [['海天 450 噸 8 台(吳特助口述)', '射出機']],
        c7: [['下週再約總經理見面', '下一步']],
      },
      answers: [
        ['Q1', 'partial', '吳特助;總經理不在', '決策者'],
        ['Q3', 'partial', '海天 450 噸 8 台', '自動化現況'],
        ['Q2', 'uncovered', ''],
        ['Q4', 'uncovered', ''],
        ['Q5', 'uncovered', ''],
        ['Q6', 'answered', '下週再約總經理'],
      ],
      said: ['去金展沒遇到總經理,只見到吳特助。', '特助說有海天 450 噸 8 台,其他要問總經理。', '留了型錄,下週再約。'],
      todos: [['再約金展總經理見面', 2]],
    },
    {
      id: 'dm_v_gy2',
      cust: 'dm_gy',
      sales: WANG,
      day: -2,
      time: '10:00',
      type: '複訪',
      set: FOLLOW,
      purpose: 'ST 系列試機結果檢討',
      cats: {
        c1: [['與黃課長檢討 ST 系列試機結果', '目的與成果']],
        c2: [
          ['試機良好,取出時間縮短 1.2 秒;預算確認 120 萬', '成果/預算'],
          ['明年要汰換 4 台海天 250 噸舊機', '擴廠/汰換', '明年'],
        ],
        c4: [['等總經理簽核', '決策進度']],
        c6: [['希望先安排教育訓練', '服務期待']],
        c7: [['下週提供正式報價與教育訓練計畫', '我方承諾', '下週']],
      },
      answers: [
        ['Q4', 'answered', '試機良好,取出時間縮短 1.2 秒;明年汰換 4 台海天 250 噸'],
        ['Q5', 'answered', '總經理簽核中'],
        ['Q6', 'answered', '下週提供正式報價與教育訓練計畫'],
        ['Q7', 'answered', '日系舊款取出機,會逐步汰換'],
        ['Q8', 'answered', '預算 120 萬,希望 1 月下單'],
      ],
      said: [
        '回冠宇看試機結果,黃課長很滿意,取出時間縮短 1.2 秒。',
        '預算確認 120 萬,在等總經理簽核。',
        '另外明年要汰換 4 台海天 250 噸舊機。',
        '客戶希望先安排教育訓練,我下週提供正式報價和教育訓練計畫。',
      ],
      insights: [['opportunity', '明年汰換 4 台海天 250 噸,可以一起提案取出機']],
      todos: [['提供冠宇正式報價與教育訓練計畫', 3]],
      sups: ['黃課長希望教育訓練排在週六,避免影響產線。'],
    },
    {
      id: 'dm_v_hy1',
      cust: 'dm_hy',
      sales: LIN,
      day: -2,
      time: '15:30',
      type: '初次',
      set: FIRST,
      purpose: '高速薄壁容器產線拜訪',
      cats: {
        c1: [['與蔡課長見面,了解薄壁容器產線', '目的與成果']],
        c2: [['需要高速取出,取出時間要小於 1 秒;預算還沒定', '規格/預算']],
        c3: [['ENGEL 300 噸 6 台;生產食品容器與杯蓋', '射出機/生產產品']],
        c5: [['目前使用歐系高速取出機', '供應商']],
        c6: [['在意速度與穩定度', '考量優先順序']],
        c7: [['提供高速機案例影片', '我方承諾']],
      },
      answers: [
        ['Q1', 'answered', '蔡課長;了解薄壁容器產線'],
        ['Q2', 'answered', '食品容器與杯蓋'],
        ['Q3', 'answered', 'ENGEL 300 噸 6 台,歐系高速取出機'],
        ['Q4', 'answered', '取出時間要小於 1 秒'],
        ['Q5', 'partial', '蔡課長使用單位;在意速度與穩定度', '決策者與預算'],
        ['Q6', 'answered', '提供高速機案例影片'],
      ],
      said: ['到和億見蔡課長,他們做食品容器和杯蓋,ENGEL 300 噸 6 台。', '現在用歐系高速取出機,要求取出時間小於 1 秒。', '在意速度和穩定度,預算還沒定。', '我會提供高速機案例影片。'],
      todos: [['提供和億高速機案例影片', 1]],
    },
    {
      id: 'dm_v_yx2',
      cust: 'dm_yx',
      sales: LIN,
      day: -1,
      time: '10:00',
      type: '複訪',
      set: FOLLOW,
      purpose: '分期付款方案討論',
      cats: {
        c1: [['與江經理、楊總討論分期付款方案', '目的與成果']],
        c2: [['分期方案接受度高,預計月底下單 4 台', '採購階段', '月底']],
        c4: [['楊總最後決定,原則同意', '決策角色']],
        c5: [['國產品牌又降價 5%', '市場消息']],
        c6: [['要求保固延長為 2 年', '服務期待']],
        c7: [[`${md(6)} 前送正式合約`, '我方承諾', md(6)]],
      },
      answers: [
        ['Q4', 'answered', '分期方案接受度高'],
        ['Q5', 'answered', '楊總最後決定,原則同意;要求保固 2 年'],
        ['Q6', 'answered', `${md(6)} 前送正式合約`],
        ['Q7', 'answered', '國產品牌取出機'],
        ['Q8', 'answered', '預算約 200 萬,月底下單'],
      ],
      said: ['再去永鑫,這次楊總也在,分期方案接受度很高。', '預計月底下單 4 台,但要求保固延長為 2 年。', '國產品牌又降價 5%。', `我答應 ${md(6)} 前送正式合約。`],
      insights: [['opportunity', '楊總說保固延長的話,可以考慮再加購 2 台']],
      todos: [['送永鑫正式合約', 6]],
      sups: ['楊總提到如果保固延長,可以考慮再加購 2 台。'],
    },
  ];

  const visits: Visit[] = [];
  const todos: Todo[] = [];
  const schedules: Schedule[] = [];
  specs.forEach((sp, i) => {
    const at = iso(sp.day, sp.time);
    const segs: Segment[] = sp.said.map((t, k) => ({ id: `${sp.id}_s${k + 1}`, source: 'dictation', text: t }));
    const segIds = segs.map((x) => x.id);
    const categories: Partial<Record<CategoryKey, CategoryItem[]>> = {};
    (Object.keys(sp.cats) as CategoryKey[]).forEach((k) => {
      categories[k] = (sp.cats[k] || []).map(([text, aspect, infoTime], j) => ({ id: `${sp.id}_${k}_${j}`, text, aspect, infoTime, status: 'explicit', sourceSegmentIds: segIds.slice(0, 2) }));
    });
    const joined = (k: CategoryKey) => (categories[k] || []).map((x) => x.text).join(';') || '未知';
    const answers: AnswerItem[] = sp.answers.map(([code, status, answer, missing]) => ({
      questionId: qid(code),
      required: true,
      status,
      answer,
      missing,
      sourceSegmentIds: answer ? segIds.slice(0, 2) : [],
    }));
    const insights: Insight[] = (sp.insights || []).map(([kind, text], j) => ({ id: `${sp.id}_in${j}`, kind, text }));
    const tds = (sp.todos || []).map(([content, due], j) => ({ id: `${sp.id}_td${j}`, content, ownerId: sp.sales, due: ymd(d(due)), keep: true }));
    const code = `V${String(d(sp.day).getFullYear()).slice(2)}${pad(d(sp.day).getMonth() + 1)}${pad(d(sp.day).getDate())}-9${pad(i + 1)}`;
    const schedId = `dm_s_${sp.id.slice(5)}`;
    visits.push({
      id: sp.id,
      code,
      scheduleId: schedId,
      customerId: sp.cust,
      salesId: sp.sales,
      visitAt: at,
      visitType: sp.type,
      questionSetId: sp.set,
      purpose: sp.purpose,
      source: 'dictation',
      status: 'confirmed',
      upload: 'done',
      stage: 5,
      raw: { segments: segs, supplements: (sp.sups || []).map((text, j) => ({ id: `${sp.id}_sp${j}`, kind: 'text', text, addedAt: iso(sp.day, '18:00') })) },
      ai: {
        mock: true,
        visitKind: sp.kind || 'effective',
        generalNotes: sp.general,
        purpose: sp.purpose,
        answers,
        summary: {
          keyPoints: { text: joined('c1'), sourceSegmentIds: [] },
          needs: { text: joined('c2'), sourceSegmentIds: [] },
          competitors: { text: joined('c5'), sourceSegmentIds: [] },
          objections: { text: joined('c6'), sourceSegmentIds: [] },
          nextSteps: { text: joined('c7'), sourceSegmentIds: [] },
        },
        categories,
        facts: [],
        uncertainties: [],
        prefs: [],
        todos: tds,
        insights,
        generatedAt: at,
      },
      editCount: 1,
      confirmedAt: iso(sp.day, '18:30'),
      confirmedBy: sp.sales,
      createdAt: at,
      updatedAt: iso(sp.day, '18:30'),
    });
    (sp.todos || []).forEach(([content, due, done], j) =>
      todos.push({
        id: `${sp.id}_t${j}`,
        customerId: sp.cust,
        visitId: sp.id,
        content,
        ownerId: sp.sales,
        due: ymd(d(due)),
        done: !!done,
        doneAt: done ? ymd(d(due)) : undefined,
        createdAt: iso(sp.day, '18:30'),
      }),
    );
    schedules.push({
      id: schedId,
      date: ymd(d(sp.day)),
      time: sp.time,
      salesId: sp.sales,
      customerId: sp.cust,
      visitType: sp.type,
      questionSetId: sp.set,
      purpose: sp.purpose,
      visitId: sp.id,
      createdBy: sp.byAdmin ? ADMIN : sp.sales,
      createdAt: iso(sp.day - 3, '17:00'),
    });
  });

  // 宏昇:沿用原本的示範拜訪(7 天前初訪)與待辦、偏好,日期更新成今天往前推
  const hsVisit = seed.visits.find((v) => v.id === 'v_hs_1') as Visit;
  const hsDay = d(-5);
  const hsCode = `V${String(hsDay.getFullYear()).slice(2)}${pad(hsDay.getMonth() + 1)}${pad(hsDay.getDate())}-001`;
  visits.push({
    ...hsVisit,
    code: hsCode,
    salesId: WANG,
    confirmedBy: WANG,
    scheduleId: 'dm_s_hs1',
    visitAt: iso(-5, '14:30'),
    createdAt: iso(-5, '14:30'),
    confirmedAt: iso(-5, '18:40'),
    updatedAt: iso(-5, '18:40'),
    ai: hsVisit.ai ? { ...hsVisit.ai, generatedAt: iso(-5, '15:00') } : hsVisit.ai,
  });
  const hsDue: Record<string, number> = { t1: 4, t2: 0, t3: 2 };
  seed.todos.forEach((t) => todos.push({ ...t, ownerId: WANG, due: ymd(d(hsDue[t.id] ?? 0)), createdAt: iso(-5, '18:40') }));
  schedules.push({
    id: 'dm_s_hs1',
    date: ymd(d(-5)),
    time: '14:30',
    salesId: WANG,
    customerId: 'c_hs',
    visitType: '初次',
    questionSetId: hsVisit.questionSetId || 'qs_new',
    purpose: '了解設備現況與擴線計畫',
    visitId: 'v_hs_1',
    createdBy: WANG,
    createdAt: iso(-7, '17:00'),
  });

  // ---------- 這週接下來的行程 ----------
  const S = (id: string, day: number, time: string, sales: string, cust: string, type: '初次' | '複訪', set: string, purpose: string, byAdmin: boolean, extra: Partial<Schedule> = {}): Schedule => ({
    id,
    date: ymd(d(day)),
    time,
    salesId: sales,
    customerId: cust,
    visitType: type,
    questionSetId: set,
    purpose,
    createdBy: byAdmin ? ADMIN : sales,
    createdAt: iso(-2, '17:00'),
    ...extra,
  });
  schedules.push(
    S('dm_s_t1', 0, '14:00', WANG, 'dm_gy', '複訪', FOLLOW, '確認教育訓練時程與正式報價', false, { endTime: '15:00' }),
    S('dm_s_t2', 0, '10:00', LIN, 'dm_dl', '複訪', FOLLOW, '說明半自動化取出方案', true),
    S('dm_s_t3', 0, '15:00', LIN, 'dm_hy', '複訪', FOLLOW, '播放高速機案例影片', false, { endTime: '16:00' }),
    S('dm_s_t4', 1, '09:30', WANG, 'dm_sf', '複訪', FOLLOW, '送無塵室規格書與認證資料', true),
    S('dm_s_t5', 1, '14:00', WANG, 'dm_tm', '複訪', FOLLOW, '大型機實績簡報', false, { endTime: '15:30' }),
    S('dm_s_t6', 2, '14:00', LIN, 'dm_yx', '複訪', FOLLOW, '送正式合約', false),
    S('dm_s_t7', 3, '10:30', LIN, 'dm_dl', '複訪', FOLLOW, '劉董參觀展示中心', false),
    S('dm_s_c1', -1, '16:00', WANG, 'dm_jz', '複訪', FIRST, '再次拜訪總經理', false, {
      status: 'cancelled',
      cancelReason: '吳特助來電說總經理臨時出國,改下週',
      cancelledAt: iso(-1, '11:20'),
      cancelledBy: WANG,
    }),
  );

  // ---------- 偏好與避免事項 ----------
  const P = (id: string, customerId: string, type: 'preference' | 'avoid', content: string, targetName: string, visitId: string): Preference => ({
    id,
    customerId,
    type,
    content,
    target: 'customer',
    targetName,
    sensitivity: 'normal',
    sourceVisitId: visitId,
    createdAt: iso(-5, '18:30'),
  });
  const preferences: Preference[] = [
    ...seed.preferences,
    P('dm_p1', 'dm_tm', 'preference', '拜訪前一天要申請廠區門禁', '泰銘汽車零件', 'dm_v_tm1'),
    P('dm_p2', 'dm_sf', 'preference', '進廠需提前三天預約,並穿無塵衣', '沛康醫材', 'dm_v_sf1'),
    P('dm_p3', 'dm_hy', 'avoid', '避免上午拜訪(上午產線換模)', '和億包材', 'dm_v_hy1'),
    P('dm_p4', 'dm_yx', 'avoid', '避免一開始就談價格,先談保固與服務', '永鑫家電塑件', 'dm_v_yx2'),
  ];

  // ---------- 寫入(同編號的更新,其他資料保留) ----------
  const upsert = <T extends { id: string }>(list: T[], items: T[]) => {
    const ids = new Set(items.map((x) => x.id));
    return [...list.filter((x) => !ids.has(x.id)), ...items];
  };
  setState((st: AppState) => ({
    ...st,
    questions: upsert(st.questions, newQs),
    questionSets: upsert(st.questionSets, [followSet]),
    customers: upsert(st.customers, customers),
    visits: upsert(st.visits, visits),
    // 原本示範資料裡「今天宏昇 09:30」那筆行程拿掉:錄影時由主管現場安排
    schedules: upsert(
      st.schedules.filter((x) => x.id !== 's_1'),
      schedules,
    ),
    todos: upsert(st.todos, todos),
    preferences: upsert(st.preferences, preferences),
  }));
  audit('import', `載入專題 Demo 資料:客戶 ${customers.length} 家、拜訪 ${visits.length} 筆、行程 ${schedules.length} 筆`);
  return { customers: customers.length, visits: visits.length, schedules: schedules.length, todos: todos.length };
}

// =====================================================================================
/**
 * 錄影用測試業務(後台「系統設定 → 示範與測試 → 建立測試業務(含行程)」)
 * - 帳號 test / 密碼 1234,姓名張志豪(業務三組);4 家虛構客戶歸他負責
 * - 前 3 個工作天各 1 筆已入庫拜訪(2 筆有效、1 筆未遇窗口的一般拜訪),讓「拜訪成效」有數字
 * - 今天起兩週的行程:上午、下午錯開,刻意留下整段空檔,方便主管在行事曆「找空檔」幫他安排
 * - 編號固定(dm_t 開頭),重複按只會把日期更新到今天,不會重複新增;其他資料不動
 */
export interface TestSalesResult {
  account: string;
  password: string;
  name: string;
  schedules: number;
  visits: number;
}

export function loadDemoTestSales(): TestSalesResult {
  const s = getState();
  const now = new Date();
  const d = (n: number) => {
    let x = new Date(now);
    let k = n;
    while (k !== 0) {
      x = addDays(x, k < 0 ? -1 : 1);
      if (x.getDay() !== 0 && x.getDay() !== 6) k += k < 0 ? 1 : -1;
    }
    if (n === 0 && (x.getDay() === 0 || x.getDay() === 6)) x = addDays(x, x.getDay() === 6 ? 2 : 1); // 週末錄影:從下週一開始排
    return x;
  };
  const iso = (n: number, hm: string) => {
    const [h, m] = hm.split(':').map(Number);
    const x = d(n);
    x.setHours(h, m, 0, 0);
    return x.toISOString();
  };
  const ADMIN = demoUsers().admin || s.users.find((u) => u.role === 'admin')?.id || 'u_chen';
  const existing = s.users.find((u) => u.account === 'test');
  const T = existing?.id || 'dm_u_test';
  const user = { id: T, account: 'test', password: existing?.password || '1234', name: existing?.name || '張志豪', team: existing?.team || '業務三組', role: 'sales' as const, active: true, createdAt: existing?.createdAt || iso(-10, '09:00') };

  // ---------- 客戶(虛構) ----------
  const ct = (id: string, name: string, title: string, department: string, decisionRole: string) => ({ id, name, title, department, decisionRole });
  const base = { customerTypes: ['終端用戶-射出成型廠'], createdAt: iso(-30, '09:00'), ownerId: T };
  const customers: Customer[] = [
    { ...base, id: 'dm_t_c1', code: 'C100601', name: '鼎峰塑膠工業股份有限公司', category: '既有客戶', phone: '03-322-4518', addr: { city: '桃園市', district: '蘆竹區', street: '南工路一段 66 號' }, industries: ['O-家電、家庭用品'], products: ['家電外殼'], markets: ['家電'], machines: [{ id: 'dm_t_c1_m1', brand: '海天', tonnage: '450', qty: 8 }], automation: { level: '半自動化', processes: ['取件'] }, contacts: [ct('dm_t_c1_p1', '蔡經理', '生管經理', '生管部', '決策者'), ct('dm_t_c1_p2', '林組長', '成型組長', '製造部', '技術評估')] },
    { ...base, id: 'dm_t_c2', code: 'C100602', name: '晉昌精密有限公司', category: '潛在客戶', phone: '04-2359-7720', addr: { city: '臺中市', district: '西屯區', street: '工業區三十路 12 號' }, industries: ['A-電腦與通訊設備、電機'], products: ['3C 電子零件'], markets: ['3C 電子'], machines: [{ id: 'dm_t_c2_m1', brand: '住友', tonnage: '130', qty: 12 }], contacts: [ct('dm_t_c2_p1', '高協理', '協理', '總經理室', '決策者')] },
    { ...base, id: 'dm_t_c3', code: 'C100603', name: '宇翔車料股份有限公司', category: '重點客戶', phone: '06-595-3381', addr: { city: '臺南市', district: '新市區', street: '中山路 201 號' }, industries: ['C-汽車零配件'], products: ['汽車零件'], markets: ['汽車'], machines: [{ id: 'dm_t_c3_m1', brand: '震雄', tonnage: '850', qty: 4 }], contacts: [ct('dm_t_c3_p1', '吳廠長', '廠長', '製造部', '決策者'), ct('dm_t_c3_p2', '陳專員', '採購專員', '採購部', '採購窗口')] },
    { ...base, id: 'dm_t_c4', code: 'C100604', name: '康禾醫療器材有限公司', category: '新客戶', phone: '037-58-2216', addr: { city: '苗栗縣', district: '竹南鎮', street: '科研路 9 號' }, industries: ['B-醫療用品'], products: ['醫療耗材'], markets: ['醫療'], contacts: [ct('dm_t_c4_p1', '謝主任', '品保主任', '品保部', '影響者')] },
  ];

  // ---------- 過去的拜訪(已入庫):2 筆有效、1 筆一般 ----------
  const FIRST = s.questionSets.find((x) => x.defaultFirstVisit)?.id || 'qs_new';
  const firstSet = s.questionSets.find((x) => x.id === FIRST);
  const qids = (firstSet?.items || []).map((it) => it.questionId);
  const qid = (i: number) => qids[i] || `q_q${i + 1}`;
  const visits: Visit[] = [];
  const schedules: Schedule[] = [];
  const pastVisit = (id: string, day: number, time: string, cust: string, purpose: string, said: string[], answered: [number, string][], cats: Partial<Record<CategoryKey, string[]>>, general?: string[]) => {
    const segs: Segment[] = said.map((t, k) => ({ id: `${id}_s${k + 1}`, source: 'dictation', text: t }));
    const segIds = segs.map((x) => x.id);
    const categories: Partial<Record<CategoryKey, CategoryItem[]>> = {};
    (Object.keys(cats) as CategoryKey[]).forEach((k) => (categories[k] = (cats[k] || []).map((text, j) => ({ id: `${id}_${k}_${j}`, text, status: 'explicit', sourceSegmentIds: segIds.slice(0, 1) }))));
    const joined = (k: CategoryKey) => (cats[k] || []).join(';') || '未知';
    const answers: AnswerItem[] = qids.slice(0, 6).map((q, i) => {
      const hit = answered.find(([n]) => n === i);
      return { questionId: q || qid(i), required: true, status: hit ? 'answered' : 'uncovered', answer: hit ? hit[1] : '', sourceSegmentIds: hit ? segIds.slice(0, 1) : [] };
    });
    const at = iso(day, time);
    const code = `V${String(d(day).getFullYear()).slice(2)}${pad(d(day).getMonth() + 1)}${pad(d(day).getDate())}-8${id.slice(-1)}`;
    const schedId = `dm_t_s_${id.slice(-2)}`;
    visits.push({
      id,
      code,
      scheduleId: schedId,
      customerId: cust,
      salesId: T,
      visitAt: at,
      visitType: '初次',
      questionSetId: FIRST,
      purpose,
      source: 'dictation',
      status: 'confirmed',
      upload: 'done',
      stage: 5,
      raw: { segments: segs, supplements: [] },
      ai: {
        mock: true,
        visitKind: general ? 'general' : 'effective',
        generalNotes: general || [],
        purpose,
        answers,
        summary: { keyPoints: { text: joined('c1'), sourceSegmentIds: [] }, needs: { text: joined('c2'), sourceSegmentIds: [] }, competitors: { text: joined('c5'), sourceSegmentIds: [] }, objections: { text: joined('c6'), sourceSegmentIds: [] }, nextSteps: { text: joined('c7'), sourceSegmentIds: [] } },
        categories,
        facts: [],
        uncertainties: [],
        prefs: [],
        todos: [],
        insights: [],
        generatedAt: at,
      },
      editCount: 1,
      confirmedAt: iso(day, '18:00'),
      confirmedBy: T,
      createdAt: at,
      updatedAt: iso(day, '18:00'),
    } as Visit);
    schedules.push({ id: schedId, date: ymd(d(day)), time, salesId: T, customerId: cust, visitType: '初次', questionSetId: FIRST, purpose, visitId: id, createdBy: T, createdAt: iso(day - 2, '17:00') });
  };
  pastVisit('dm_t_v01', -3, '10:00', 'dm_t_c1', '了解設備現況與汰換計畫',
    ['今天見了蔡經理和林組長,主要了解他們成型課的設備狀況。', '目前有海天 450 噸 8 台,取件一半還是人工。', '蔡經理說明年想先汰換 3 台舊取出機,最在意交期和售後。', '我下週提供 450 噸用的取出機方案和報價。'],
    [[0, '蔡經理(生管經理,決策者)、林組長(成型組長);了解設備與汰換計畫'], [2, '海天 450 噸 8 台,取件一半人工'], [3, '明年想先汰換 3 台舊取出機'], [4, '蔡經理決定,重視交期與售後'], [5, '下週提供方案與報價']],
    { c1: ['了解成型課設備狀況與汰換計畫'], c2: ['明年預計汰換 3 台取出機'], c3: ['海天 450 噸 8 台,取件一半人工'], c6: ['最在意交期與售後'], c7: ['下週提供取出機方案與報價'] });
  pastVisit('dm_t_v02', -2, '14:00', 'dm_t_c3', '自我介紹並了解產線',
    ['吳廠長帶我看了一下產線,震雄 850 噸 4 台。', '他們主要做汽車保險桿,大件取出現在很吃人力。', '吳廠長愛泡茶,聊了很多,下次可以帶點茶葉。', '採購由陳專員對口,預算要等明年第一季。'],
    [[0, '吳廠長(決策者)、陳專員(採購窗口);看產線'], [1, '汽車保險桿'], [2, '震雄 850 噸 4 台'], [4, '吳廠長決定,採購陳專員對口']],
    { c1: ['參觀產線並自我介紹'], c3: ['震雄 850 噸 4 台,大件取出吃人力'], c4: ['採購由陳專員對口'], c6: ['吳廠長愛泡茶(個人喜好)'], c2: ['預算等明年第一季'] });
  pastVisit('dm_t_v03', -1, '10:30', 'dm_t_c2', '初次拜訪高協理',
    ['到了晉昌,高協理臨時被叫去開會,沒見到。', '跟櫃台留了名片和型錄,約下週再來。'],
    [],
    { c1: ['高協理臨時開會未見到,留下名片與型錄'], c7: ['下週再約'] },
    ['未遇窗口']);

  // ---------- 接下來兩週的行程:刻意留空檔 ----------
  const S = (id: string, day: number, time: string, endTime: string, cust: string, type: '初次' | '複訪', purpose: string, byAdmin = false): Schedule => ({
    id,
    date: ymd(d(day)),
    time,
    endTime,
    salesId: T,
    customerId: cust,
    visitType: type,
    questionSetId: FIRST,
    purpose,
    createdBy: byAdmin ? ADMIN : T,
    createdAt: iso(-1, '17:00'),
  });
  schedules.push(
    S('dm_t_s11', 0, '09:30', '11:00', 'dm_t_c4', '初次', '初次拜訪,了解醫材產線'),
    S('dm_t_s12', 0, '15:00', '16:00', 'dm_t_c1', '複訪', '說明取出機方案與報價'),
    S('dm_t_s13', 1, '10:00', '12:00', 'dm_t_c3', '複訪', '送大件取出案例資料', true),
    S('dm_t_s14', 2, '13:30', '15:00', 'dm_t_c2', '初次', '再次拜訪高協理'),
    // 第 3 個工作天整天空著:錄影時由主管在這裡「找空檔」安排
    S('dm_t_s15', 4, '09:00', '10:30', 'dm_t_c1', '複訪', '安排試機時間'),
    S('dm_t_s16', 4, '14:00', '16:00', 'dm_t_c3', '複訪', '吳廠長確認預算與時程'),
    S('dm_t_s17', 5, '10:30', '11:30', 'dm_t_c4', '複訪', '送無塵規格書'),
    S('dm_t_s18', 6, '14:30', '16:00', 'dm_t_c2', '複訪', '提供 130 噸取出機報價'),
    S('dm_t_s19', 7, '09:30', '11:00', 'dm_t_c1', '複訪', '試機'),
  );

  const upsert = <X extends { id: string }>(list: X[], items: X[]) => {
    const ids = new Set(items.map((x) => x.id));
    return [...list.filter((x) => !ids.has(x.id)), ...items];
  };
  setState((st: AppState) => ({
    ...st,
    users: upsert(st.users, [user]),
    customers: upsert(st.customers, customers),
    visits: upsert(st.visits, visits),
    schedules: upsert(st.schedules, schedules),
  }));
  audit('import', `建立測試業務 ${user.name}(帳號 ${user.account}):客戶 ${customers.length} 家、拜訪 ${visits.length} 筆、行程 ${schedules.length} 筆`);
  return { account: user.account, password: user.password, name: user.name, schedules: schedules.length, visits: visits.length };
}
