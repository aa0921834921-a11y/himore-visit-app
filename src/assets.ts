// 素材對照:編號來自「素材逐個生成提示詞清單」。Metro 只接受字面路徑,所以逐一列出。
export const ICON = {
  mic: require('../assets/ui/icons/b001.png'), // B-001 麥克風
  dictate: require('../assets/ui/icons/b002.png'), // B-002 口述
  text: require('../assets/ui/icons/b003.png'), // B-003 文字輸入
  upload: require('../assets/ui/icons/b004.png'), // B-004 雲端上傳
  uploaded: require('../assets/ui/icons/b005.png'), // B-005 上傳完成
  ai: require('../assets/ui/icons/b006.png'), // B-006 AI
  bank: require('../assets/ui/icons/b007.png'), // B-007 題庫
  customer: require('../assets/ui/icons/b008.png'), // B-008 客戶
  folder: require('../assets/ui/icons/b009.png'), // B-009 客戶檔案
  warn: require('../assets/ui/icons/b010.png'), // B-010 警示
  check: require('../assets/ui/icons/b011.png'), // B-011 勾選
  lock: require('../assets/ui/icons/b012.png'), // B-012 鎖
  calendar: require('../assets/ui/icons/b013.png'), // B-013 日曆
  bell: require('../assets/ui/icons/b014.png'), // B-014 通知
  gear: require('../assets/ui/icons/b015.png'), // B-015 設定
  sync: require('../assets/ui/icons/b016.png'), // B-016 同步
  offline: require('../assets/ui/icons/b017.png'), // B-017 離線
  download: require('../assets/ui/icons/b018.png'), // B-018 下載
  csv: require('../assets/ui/icons/b019.png'), // B-019 CSV
  search: require('../assets/ui/icons/b020.png'), // B-020 搜尋
  filter: require('../assets/ui/icons/b021.png'), // B-021 篩選
  edit: require('../assets/ui/icons/b022.png'), // B-022 編輯
  star: require('../assets/ui/icons/b023.png'), // B-023 星號
  dot: require('../assets/ui/icons/b024.png'), // B-024 紅點
  flag: require('../assets/ui/icons/b025.png'), // B-025 標記重點
  photo: require('../assets/ui/icons/b026.png'), // B-026 照片
  attach: require('../assets/ui/icons/b027.png'), // B-027 附件
  paste: require('../assets/ui/icons/b028.png'), // B-028 貼上
  trash: require('../assets/ui/icons/b029.png'), // B-029 清除
  back: require('../assets/ui/icons/b030.png'), // B-030 返回
  more: require('../assets/ui/icons/b031.png'), // B-031 更多
  play: require('../assets/ui/icons/b032.png'), // B-032 播放
  pause: require('../assets/ui/icons/b033.png'), // B-033 暫停
  stop: require('../assets/ui/icons/b034.png'), // B-034 停止
  plus: require('../assets/ui/icons/b035.png'), // B-035 新增
  user: require('../assets/ui/icons/b036.png'), // B-036 使用者
  users: require('../assets/ui/icons/b037.png'), // B-037 多人
  spinner: require('../assets/ui/icons/b038.png'), // B-038 處理中
  down: require('../assets/ui/icons/b039.png'), // B-039 向下展開
  right: require('../assets/ui/icons/b040.png'), // B-040 向右前往
  robot: require('../assets/ui/icons/b041.png'), // B-041 產品系列
  machine: require('../assets/ui/icons/b042.png'), // B-042 機台導入
  home: require('../assets/ui/icons/b043.png'), // B-043 首頁
} as const;

export type IconName = keyof typeof ICON;

export const NAV = {
  homeOff: require('../assets/ui/nav/a06_1.png'), // A-06-1
  customersOff: require('../assets/ui/nav/a06_2.png'), // A-06-2
  recordOff: require('../assets/ui/nav/a06_3.png'), // A-06-3
  meOff: require('../assets/ui/nav/a06_4.png'), // A-06-4
  homeOn: require('../assets/ui/nav/a07_1.png'), // A-07-1
  customersOn: require('../assets/ui/nav/a07_2.png'), // A-07-2
  recordOn: require('../assets/ui/nav/a07_3.png'), // A-07-3
  meOn: require('../assets/ui/nav/a07_4.png'), // A-07-4
  recordButton: require('../assets/ui/nav/a08.png'), // A-08 中央記錄按鈕
  recordButtonPressed: require('../assets/ui/nav/a09.png'), // A-09 按下
  pending: require('../assets/ui/nav/pending.png'), // 待確認(數字紅點由程式加)
  // 導覽列底板切成 5 段:左端、左直段(可伸縮)、中間拱起、右直段(可伸縮)、右端 → 任何手機寬度都不變形
  barL: require('../assets/ui/nav/bar_l.png'),
  barLS: require('../assets/ui/nav/bar_ls.png'),
  barC: require('../assets/ui/nav/bar_c.png'),
  barRS: require('../assets/ui/nav/bar_rs.png'),
  barR: require('../assets/ui/nav/bar_r.png'),
  glowL: require('../assets/ui/nav/glow_l.png'), // 選取光板:最左(首頁)
  glowM: require('../assets/ui/nav/glow_m.png'), // 選取光板:中間
  glowR: require('../assets/ui/nav/glow_r.png'), // 選取光板:最右(我的)
  socket: require('../assets/ui/nav/socket.png'), // 記錄按鈕底座
};

export const REC = {
  idle: require('../assets/ui/rec/e001.png'), // E-001 錄音主按鈕 待機
  recording: require('../assets/ui/rec/e002.png'), // E-002 錄音中
  locked: require('../assets/ui/rec/e003.png'), // E-003 鎖定
  waveActive: require('../assets/ui/rec/e004.png'), // E-004 聲波(錄音中)
  waveIdle: require('../assets/ui/rec/e005.png'), // E-005 聲波(待機)
  timerFrame: require('../assets/ui/rec/e006.png'), // E-006 計時器底框
};

export const CTL = {
  checkboxOff: require('../assets/ui/ctl/c011.png'), // C-011
  checkboxOn: require('../assets/ui/ctl/c012.png'), // C-012
  radioOff: require('../assets/ui/ctl/c013.png'), // C-013
  radioOn: require('../assets/ui/ctl/c014.png'), // C-014
  toggleOff: require('../assets/ui/onb/switch_off.png'), // C-015
  toggleOn: require('../assets/ui/onb/switch_on.png'), // C-016
};

export const STATE = {
  done: require('../assets/ui/state/c026.png'), // C-026 完成圓點
  active: require('../assets/ui/state/c027.png'), // C-027 進行中圓點
  waiting: require('../assets/ui/state/c028.png'), // C-028 等待圓環
  badge: require('../assets/ui/state/d011.png'), // D-011 完成徽章
  empty: require('../assets/ui/state/f008.png'), // F-008 空狀態插圖
};

export const BG = {
  base: require('../assets/ui/bg/g001.jpg'), // G-001
  login: require('../assets/ui/bg/g002.jpg'), // G-002
  home: require('../assets/ui/bg/g003.jpg'), // G-003
  record: require('../assets/ui/bg/g004.jpg'), // G-004
  process: require('../assets/ui/bg/g005.jpg'), // G-005
  admin: require('../assets/ui/bg/g006.jpg'), // G-006
};

/** 電腦瀏覽器兩側的裝飾:登入背景(G-002)角落的光帶,去背後放在畫面左上/右下 */
export const DESK = {
  tl: require('../assets/ui/bg/desk_tl.png'),
  tlRatio: 877 / 404,
  br: require('../assets/ui/bg/desk_br.png'),
  brRatio: 878 / 456,
};

export const BRAND = {
  // 暫用:GPT 依官網截圖重製的標誌。正式上線前請換成哈鏌官方檔案(同檔名覆蓋即可)。
  logo: require('../assets/ui/brand/logo_white.png'),
  logoRatio: 2400 / 422,
};

/** 首頁(GPT 設計稿):光線、卡片角落光暈、橘色按鈕(切成左/中/右三段,寬度可伸縮)、3D 圖示 */
export const HOME = {
  swoosh: require('../assets/ui/home/swoosh.png'),
  cardGlow: require('../assets/ui/home/card_glow.png'),
  btnL: require('../assets/ui/home/btn_l.png'),
  btnM: require('../assets/ui/home/btn_m.png'),
  btnR: require('../assets/ui/home/btn_r.png'),
  btnPL: require('../assets/ui/home/btn_p_l.png'),
  btnPM: require('../assets/ui/home/btn_p_m.png'),
  btnPR: require('../assets/ui/home/btn_p_r.png'),
  icPending: require('../assets/ui/home/ic_pending.png'),
  icCloudUp: require('../assets/ui/home/ic_cloud_up.png'),
  icCloudDone: require('../assets/ui/home/ic_cloud_done.png'),
  icCloudWarn: require('../assets/ui/home/ic_cloud_warn.png'),
};

/** 首頁玻璃框(GPT 設計稿切成九宮格:四角固定、四邊與中間伸縮,卡片高度任意都不變形) */
export const FRAME = {
  big: { tl: require('../assets/ui/home/fb_tl.png'),t: require('../assets/ui/home/fb_t.png'),tr: require('../assets/ui/home/fb_tr.png'),l: require('../assets/ui/home/fb_l.png'),c: require('../assets/ui/home/fb_c.png'),r: require('../assets/ui/home/fb_r.png'),bl: require('../assets/ui/home/fb_bl.png'),b: require('../assets/ui/home/fb_b.png'),br: require('../assets/ui/home/fb_br.png') },
  mini: { tl: require('../assets/ui/home/fm_tl.png'),t: require('../assets/ui/home/fm_t.png'),tr: require('../assets/ui/home/fm_tr.png'),l: require('../assets/ui/home/fm_l.png'),c: require('../assets/ui/home/fm_c.png'),r: require('../assets/ui/home/fm_r.png'),bl: require('../assets/ui/home/fm_bl.png'),b: require('../assets/ui/home/fm_b.png'),br: require('../assets/ui/home/fm_br.png') },
  row: { tl: require('../assets/ui/home/fr_tl.png'),t: require('../assets/ui/home/fr_t.png'),tr: require('../assets/ui/home/fr_tr.png'),l: require('../assets/ui/home/fr_l.png'),c: require('../assets/ui/home/fr_c.png'),r: require('../assets/ui/home/fr_r.png'),bl: require('../assets/ui/home/fr_bl.png'),b: require('../assets/ui/home/fr_b.png'),br: require('../assets/ui/home/fr_br.png') },
  rowOn: { tl: require('../assets/ui/home/fo_tl.png'),t: require('../assets/ui/home/fo_t.png'),tr: require('../assets/ui/home/fo_tr.png'),l: require('../assets/ui/home/fo_l.png'),c: require('../assets/ui/home/fo_c.png'),r: require('../assets/ui/home/fo_r.png'),bl: require('../assets/ui/home/fo_bl.png'),b: require('../assets/ui/home/fo_b.png'),br: require('../assets/ui/home/fo_br.png') }, // 選中的清單列(橘色)
};

/** 網頁版用:九宮格框合成一整張,交給瀏覽器的 border-image 伸縮(iPhone Safari 拼接小圖會出現細線) */
export const FRAME_FULL = {
  big: { src: require('../assets/ui/home/fb_full.png'), slice: 104 },
  mini: { src: require('../assets/ui/home/fm_full.png'), slice: 96 },
  row: { src: require('../assets/ui/home/fr_full.png'), slice: 109 },
  rowOn: { src: require('../assets/ui/home/fo_full.png'), slice: 109 },
};

/** 首頁小元件:標籤框(左/中/右)、日曆、勾選框、箭頭、橘色標題豎線 */
export const HOME_UI = {
  chipL: require('../assets/ui/home/chip_l.png'),
  chipM: require('../assets/ui/home/chip_m.png'),
  chipR: require('../assets/ui/home/chip_r.png'),
  calendar: require('../assets/ui/home/ic_calendar.png'),
  cbOn: require('../assets/ui/home/cb_on.png'),
  cbOff: require('../assets/ui/home/cb_off.png'),
  chevron: require('../assets/ui/home/chevron.png'),
  titleBar: require('../assets/ui/home/title_bar.png'),
};

/** 客戶頁(GPT 設計稿):玻璃膠囊框、標籤框(左/中/右三段)、線條圖示、頭像框、新增按鈕、分隔光線 */
export const LIST = {
  fieldL: require('../assets/ui/list/field_l.png'),
  fieldM: require('../assets/ui/list/field_m.png'),
  fieldR: require('../assets/ui/list/field_r.png'),
  chipOL: require('../assets/ui/list/chip_o_l.png'),
  chipOM: require('../assets/ui/list/chip_o_m.png'),
  chipOR: require('../assets/ui/list/chip_o_r.png'),
  chipTL: require('../assets/ui/list/chip_t_l.png'),
  chipTM: require('../assets/ui/list/chip_t_m.png'),
  chipTR: require('../assets/ui/list/chip_t_r.png'),
  chipRL: require('../assets/ui/list/chip_r_l.png'),
  chipRM: require('../assets/ui/list/chip_r_m.png'),
  chipRR: require('../assets/ui/list/chip_r_r.png'),
  icSearch: require('../assets/ui/list/ic_search.png'),
  icUser: require('../assets/ui/list/ic_user.png'),
  icCalendar: require('../assets/ui/list/ic_calendar_line.png'),
  icPeople: require('../assets/ui/list/ic_people.png'),
  icSync: require('../assets/ui/list/ic_sync.png'),
  avatarRing: require('../assets/ui/list/avatar_ring.png'),
  btnAdd: require('../assets/ui/list/btn_add.png'),
  divider: require('../assets/ui/list/divider.png'),
  glowBR: require('../assets/ui/list/glow_br.png'), // 客戶卡片右下角橘光
  // 表單輸入框:細膠囊框(深色內部+細亮線)
  inputL: require('../assets/ui/list/input_l.png'),
  inputM: require('../assets/ui/list/input_m.png'),
  inputR: require('../assets/ui/list/input_r.png'),
  docClock: require('../assets/ui/list/ic_doc_clock.png'), // 未指定客戶的拜訪
  empty: require('../assets/ui/list/empty.png'), // 沒有資料(資料夾+放大鏡+發光底座)
};

/** 開始記錄頁(GPT 設計稿):返回鈕、標題光線、圖示底座、記錄方式圖示、勾 */
export const RUI = {
  back: require('../assets/ui/rec/btn_back.png'),
  titleGlow: require('../assets/ui/rec/title_glow.png'),
  socketT: require('../assets/ui/rec/socket_t.png'),
  socketO: require('../assets/ui/rec/socket_o.png'),
  mic: require('../assets/ui/rec/ic_mic.png'),
  upload: require('../assets/ui/rec/ic_upload.png'),
  dictate: require('../assets/ui/rec/ic_dictate.png'),
  text: require('../assets/ui/rec/ic_text.png'),
  checkO: require('../assets/ui/rec/ic_check_o.png'),
  check: require('../assets/ui/rec/ic_check.png'),
  layers: require('../assets/ui/rec/ic_layers.png'),
  list: require('../assets/ui/rec/ic_list.png'),
};

/** 登入頁(GPT 設計稿):官方標誌(圖形上色+白色字樣)、標誌底座、欄位圖示 */
export const LOGIN = {
  mark: require('../assets/ui/login/logo_mark.png'),
  markRatio: 465 / 405,
  word: require('../assets/ui/login/logo_word.png'),
  wordRatio: 753 / 110,
  base: require('../assets/ui/login/logo_base.png'),
  building: require('../assets/ui/login/ic_building.png'),
  lockLine: require('../assets/ui/login/ic_lock_line.png'),
  user: require('../assets/ui/login/ic_user_solid.png'),
  lock: require('../assets/ui/login/ic_lock_solid.png'),
  eye: require('../assets/ui/login/ic_eye.png'),
  eyeOff: require('../assets/ui/login/ic_eye_off.png'),
  login: require('../assets/ui/login/ic_login.png'),
  gear: require('../assets/ui/login/ic_gear.png'),
  info: require('../assets/ui/login/ic_info.png'),
  shield: require('../assets/ui/login/ic_shield.png'),
};

/** 初始設定頁(GPT 設計稿):麥克風/鈴鐺插圖、播放鍵 */
export const ONB = {
  mic: require('../assets/ui/onb/ill_mic.png'),
  bell: require('../assets/ui/onb/ill_bell.png'),
  play: require('../assets/ui/onb/ic_play.png'),
  cards: [require('../assets/ui/onb/onb_1.png'), require('../assets/ui/onb/onb_2.png'), require('../assets/ui/onb/onb_3.png')],
};

/** 「我的」頁(GPT 設計稿):圖示底座、各列圖示 */
export const ME = {
  tile: require('../assets/ui/me/tile.png'),
  bell: require('../assets/ui/me/ic_bell_line.png'),
  cloudCheck: require('../assets/ui/me/ic_cloud_check.png'),
  folder: require('../assets/ui/me/ic_folder_line.png'),
  ai: require('../assets/ui/me/ic_ai_chip.png'),
  megaphone: require('../assets/ui/me/ic_megaphone.png'),
  grid: require('../assets/ui/me/ic_grid.png'),
};

/** 管理後台左側選單(GPT 設計稿):7 個選單圖示、選中橘色光板(左/中/右三段)、登出 */
export const ADMIN = {
  home: require('../assets/ui/admin/home.png'),
  customers: require('../assets/ui/admin/customers.png'),
  questions: require('../assets/ui/admin/questions.png'),
  schedule: require('../assets/ui/admin/schedule.png'),
  visits: require('../assets/ui/admin/visits.png'),
  usage: require('../assets/ui/admin/usage.png'),
  settings: require('../assets/ui/admin/settings.png'),
  logout: require('../assets/ui/admin/logout.png'),
  activeL: require('../assets/ui/admin/active_l.png'),
  activeM: require('../assets/ui/admin/active_m.png'),
  activeR: require('../assets/ui/admin/active_r.png'),
};

/** 後台行事曆(GPT 設計稿) */
export const CAL = {
  evT: require('../assets/ui/cal/ev_t.png'), // 行程卡外框:已完成
  evY: require('../assets/ui/cal/ev_y.png'), // 已排定
  evR: require('../assets/ui/cal/ev_r.png'), // 已取消
  evSlice: 40,
  sel: require('../assets/ui/cal/sel_o.png'), // 月曆選中框
  selSlice: 50,
  icClock: require('../assets/ui/cal/ic_clock_y.png'),
  icX: require('../assets/ui/cal/ic_x_r.png'),
  icCheck: require('../assets/ui/cal/ic_check_t.png'),
  icCalT: require('../assets/ui/cal/ic_cal_t.png'),
  icCalClock: require('../assets/ui/cal/ic_calclock_y.png'),
  icCalO: require('../assets/ui/cal/ic_cal_o.png'),
  icTarget: require('../assets/ui/cal/ic_target.png'),
  icComment: require('../assets/ui/cal/ic_comment.png'),
  icBuilding: require('../assets/ui/cal/ic_building.png'),
  icUser: require('../assets/ui/cal/ic_user.png'),
  icCalendar: require('../assets/ui/cal/ic_calendar.png'),
  icSpark: require('../assets/ui/cal/ic_spark.png'),
  icPencil: require('../assets/ui/cal/ic_pencil.png'),
  icTrash: require('../assets/ui/cal/ic_trash.png'),
  btnRL: require('../assets/ui/cal/btn_r_l.png'),
  btnRM: require('../assets/ui/cal/btn_r_m.png'),
  btnRR: require('../assets/ui/cal/btn_r_r.png'),
  addL: require('../assets/ui/cal/add_l.png'),
  addM: require('../assets/ui/cal/add_m.png'),
  addR: require('../assets/ui/cal/add_r.png'),
  addRatio: { l: 53 / 90, r: 40 / 90 },
  now: require('../assets/ui/cal/now.png'),
  nowRatio: 200 / 71,
  stripe: require('../assets/ui/cal/stripe.png'),
};

/** 我的行程(GPT 設計稿):週曆日期格、時間軸圓點、黃色標籤、取消鍵、拖拉把手 */
export const SCHED = {
  day: require('../assets/ui/sched/day.png'),
  dayOn: require('../assets/ui/sched/day_on.png'),
  node: require('../assets/ui/sched/node.png'),
  close: require('../assets/ui/sched/close.png'),
  handle: require('../assets/ui/sched/handle.png'),
  handleRatio: 96 / 73,
  chipYL: require('../assets/ui/sched/chip_y_l.png'),
  chipYM: require('../assets/ui/sched/chip_y_m.png'),
  chipYR: require('../assets/ui/sched/chip_y_r.png'),
};

/** 記錄流程頁(GPT 設計稿):補充資料、錄音同意、錄音中、處理中 */
export const FLOW = {
  icCheckCircle: require('../assets/ui/flow/ic_check_circle.png'),
  icChipCircuit: require('../assets/ui/flow/ic_chip_circuit.png'),
  icExternal: require('../assets/ui/flow/ic_external.png'),
  icFlag: require('../assets/ui/flow/ic_flag.png'),
  icGroup: require('../assets/ui/flow/ic_group.png'),
  icPause: require('../assets/ui/flow/ic_pause.png'),
  icStop: require('../assets/ui/flow/ic_stop.png'),
  recBtn: require('../assets/ui/flow/rec_btn.png'),
  recBtnOn: require('../assets/ui/flow/rec_btn_on.png'),
  recBtnResume: require('../assets/ui/flow/rec_btn_resume.png'),
  recConsent: require('../assets/ui/flow/rec_consent.png'),
  recHero: require('../assets/ui/flow/rec_hero.png'),
  supCamera: require('../assets/ui/flow/sup_camera.png'),
  supFolder: require('../assets/ui/flow/sup_folder.png'),
  supGallery: require('../assets/ui/flow/sup_gallery.png'),
  supMic: require('../assets/ui/flow/sup_mic.png'),
  supText: require('../assets/ui/flow/sup_text.png'),
  supUpload: require('../assets/ui/flow/sup_upload.png'),
  heroRatio: 472 / 640,
};

/** AI 助理:機器人頭像、光球入口(使用者提供);其餘圖示先用現有素材,GPT 切圖到了再換 */
export const AI = {
  orb: require('../assets/ui/ai/orb.png'), // 首頁浮動按鈕(光球)
  robot: require('../assets/ui/ai/robot.png'), // 新對話歡迎畫面(大)
  avatar: require('../assets/ui/ai/robot_avatar.png'), // 對話頭像
  icDoc: require('../assets/ui/ai/ic_doc.png'), // 出處標籤、週報卡片標題(A-1)
  icZip: require('../assets/ui/ai/ic_zip.png'), // 壓縮檔(C-1)
  icWarn: require('../assets/ui/ai/ic_warn.png'), // 警示(C-2)
  icShare: require('../assets/ui/ai/ic_share.png'), // 分享(C-3)
  icDownload: require('../assets/ui/ai/ic_download.png'), // 下載(C-4)
  icCopy: require('../assets/ui/ai/ic_copy.png'), // 複製(C-5)
  icFull: require('../assets/ui/ai/ic_full.png'), // 看全文(C-6)
  icMic: require('../assets/ui/ai/ic_mic.png'), // 麥克風(B-5)
  newChat: require('../assets/ui/ai/new_chat.png'), // 新對話圓形按鈕(B-4,文字由程式加)
  send: require('../assets/ui/ai/send.png'), // 送出按鈕(B-3)
  bubbleUser: require('../assets/ui/ai/bubble_user.png'), // 使用者訊息氣泡(B-1,九宮格)
  bubbleBot: require('../assets/ui/ai/bubble_bot.png'), // 助理訊息氣泡(B-2,九宮格)
  tip: require('../assets/ui/ai/tip.png'), // 首頁提示膠囊(D-1)
};
