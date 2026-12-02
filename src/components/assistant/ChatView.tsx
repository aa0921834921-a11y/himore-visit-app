import React, { createContext, useContext, useEffect, useState } from 'react';
import { Animated, Easing, Image, ImageSourcePropType, Linking, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';
import { Sheet } from '../Sheet';
import { Txt } from '../ui';
import { Capsule3, GlassFrame } from '../GlassFrame';
import { NineImage } from '../NineImage';
import { AI, CAL, HOME, HOME_UI, LIST } from '../../assets';
import { C, SP, T } from '../../theme';
import { showToast } from '../../store/store';
import { audit } from '../../store/actions';
import { copyText, saveTextFile } from '../../services/export';
import { useRecorder } from '../../services/recorder';
import { remoteTranscribeShort } from '../../services/ai/remote';
import { HELP_EXAMPLES } from '../../services/assistant/engine';
import { cancelCorrections, chooseOption, confirmCorrections, sendMessage, toggleConfirmItem, useAssistantChat } from '../../services/assistant/store';
import type { Block, ChatMsg, ConfirmItem, Ref } from '../../services/assistant/types';

/** 後台側欄(設計稿 E):回答改成卡片、每一點下方列出處、沒有麥克風 */
const AdminMode = createContext(false);

/**
 * AI 助理對話(GPT 設計稿 A/B/C):前台對話頁與後台側欄共用
 * onOpenVisit / onOpenCustomer:點出處標籤、客戶名稱時要去的頁面(前台與後台不同)
 */
export function ChatView({
  onOpenVisit,
  onOpenCustomer,
  isAdmin,
  bottomPad = 0,
}: {
  onOpenVisit: (visitId: string) => void;
  onOpenCustomer: (customerId: string) => void;
  isAdmin?: boolean;
  bottomPad?: number;
}) {
  const chat = useAssistantChat();
  const [scroller, setScroller] = useState<{ scrollToEnd: (o?: { animated?: boolean }) => void } | null>(null);
  const [full, setFull] = useState<{ title: string; text: string } | null>(null);
  const lastAssistant = [...chat.msgs].reverse().find((m) => m.role === 'assistant');
  const suggestions = isAdmin
    ? ['這個月大家有哪些商機?', '最近客戶最常提的顧慮', '整理全組這週週報', '誰提過要汰換機台?']
    : ['整理這週週報', '匯出某客戶的錄音', '誰提過要汰換機台?', '宏昇談過的預算是多少?'];

  return (
    <AdminMode.Provider value={!!isAdmin}>
      <View style={{ flex: 1 }}>
        <ScrollView
          ref={setScroller as never}
          style={{ flex: 1 }}
          contentContainerStyle={styles.list}
          keyboardShouldPersistTaps="handled"
          onContentSizeChange={() => scroller?.scrollToEnd({ animated: true })}
        >
          {chat.msgs.length === 0 ? <Welcome isAdmin={isAdmin} /> : null}
          {chat.msgs.map((m) =>
            m.role === 'user' ? (
              <UserBubble key={m.id} text={m.text || ''} />
            ) : (
              <BotMessage key={m.id} m={m} live={m.id === lastAssistant?.id} onOpenVisit={onOpenVisit} onOpenCustomer={onOpenCustomer} onFull={(title, text) => setFull({ title, text })} />
            ),
          )}
        </ScrollView>
        {/* 建議問題:點一下直接送出 */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={styles.suggest} keyboardShouldPersistTaps="handled">
          {(chat.msgs.length ? suggestions : []).map((q) => (
            <Pressable
              key={q}
              onPress={() => sendMessage(q.replace('某客戶', '').trim())}
              disabled={chat.busy}
              accessibilityRole="button"
              style={({ pressed }) => [styles.sugChip, { opacity: chat.busy ? 0.5 : pressed ? 0.7 : 1 }]}
            >
              <Capsule3 l={LIST.chipTL} m={LIST.chipTM} r={LIST.chipTR} cap={18} />
              <Txt size={T.small} weight="700" color="#CFF7FA">
                {q}
              </Txt>
            </Pressable>
          ))}
        </ScrollView>
        <InputBar busy={chat.busy} bottomPad={bottomPad} admin={!!isAdmin} />
        <Sheet visible={!!full} onClose={() => setFull(null)} title={full?.title} center maxHeight="88%">
          <Txt selectable style={{ lineHeight: 24 }}>
            {full?.text}
          </Txt>
        </Sheet>
      </View>
    </AdminMode.Provider>
  );
}

// ---------------------------------------------------------------- 歡迎畫面(還沒開始對話)

function Welcome({ isAdmin }: { isAdmin?: boolean }) {
  const examples = isAdmin ? ['這個月大家有哪些商機?', ...HELP_EXAMPLES.slice(1, 4)] : HELP_EXAMPLES.slice(0, 4);
  return (
    <View style={{ alignItems: 'center', paddingTop: SP.lg }}>
      <Image source={AI.robot} style={{ width: 170, height: 170 }} />
      <Txt size={T.h2} weight="800" style={{ marginTop: SP.sm }}>
        嗨,我是 AI 助理
      </Txt>
      <Txt color={C.text2} center style={{ marginTop: 6, lineHeight: 22 }}>
        {isAdmin ? '可以問全組的拜訪紀錄、整理週報、\n匯出內容與檔案' : '可以問你的拜訪紀錄、整理週報、\n匯出內容與檔案,或一句話更正紀錄'}
      </Txt>
      <View style={{ alignSelf: 'stretch', gap: 10, marginTop: SP.lg }}>
        {examples.map((q) => (
          <Pressable key={q} onPress={() => sendMessage(q)} accessibilityRole="button" style={({ pressed }) => [styles.example, pressed && { opacity: 0.75 }]}>
            <Capsule3 l={LIST.fieldL} m={LIST.fieldM} r={LIST.fieldR} cap={48 * (104 / 168)} />
            <Txt weight="700" color="#DDF6F8" numberOfLines={1} style={{ flex: 1 }}>
              {q}
            </Txt>
            <Image source={HOME_UI.chevron} style={{ width: 14, height: 14 }} />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

// ---------------------------------------------------------------- 氣泡

// 氣泡九宮格(GPT 素材 B-1/B-2):原圖切線像素與顯示寬度
const USER_SLICE: [number, number, number, number] = [60, 80, 70, 76];
const USER_W = USER_SLICE.map((x) => x * 0.32) as [number, number, number, number];
const BOT_SLICE: [number, number, number, number] = [95, 40, 40, 54];
const BOT_W = BOT_SLICE.map((x) => x * 0.42) as [number, number, number, number];

/** 助理的訊息氣泡(左上角有指向頭像的小尾巴) */
function BotBubble({ children, style }: { children: React.ReactNode; style?: object }) {
  return (
    <View style={[styles.botBubble, style]}>
      <NineImage src={AI.bubbleBot} slice={BOT_SLICE} width={BOT_W} />
      {children}
    </View>
  );
}

function UserBubble({ text }: { text: string }) {
  return (
    <View style={styles.userRow}>
      <View style={styles.userBubble}>
        <NineImage src={AI.bubbleUser} slice={USER_SLICE} width={USER_W} />
        <Txt weight="800" color="#FFFFFF" style={{ lineHeight: 22 }}>
          {text}
        </Txt>
      </View>
    </View>
  );
}

function Avatar() {
  return (
    <View style={styles.avatar}>
      <Image source={AI.avatar} style={{ width: '100%', height: '100%' }} />
    </View>
  );
}

function BotMessage({
  m,
  live,
  onOpenVisit,
  onOpenCustomer,
  onFull,
}: {
  m: ChatMsg;
  live: boolean;
  onOpenVisit: (id: string) => void;
  onOpenCustomer: (id: string) => void;
  onFull: (title: string, text: string) => void;
}) {
  return (
    <View style={styles.botRow}>
      <Avatar />
      <View style={{ flex: 1, gap: 10, paddingRight: 2 }}>
        {m.pending ? (
          <BotBubble style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Dots />
            <Txt size={T.small} color="#BFE9EE" style={{ flexShrink: 1 }}>
              {m.progress || '正在查詢拜訪紀錄…'}
            </Txt>
          </BotBubble>
        ) : (
          (m.blocks || []).map((b, i) => <BlockView key={i} b={b} msgId={m.id} index={i} live={live} onOpenVisit={onOpenVisit} onOpenCustomer={onOpenCustomer} onFull={onFull} />)
        )}
      </View>
    </View>
  );
}

/** 處理中:三個跳動的青色點 */
function Dots() {
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(v, { toValue: 3, duration: 1200, easing: Easing.linear, useNativeDriver: false }));
    loop.start();
    return () => loop.stop();
  }, [v]);
  return (
    <View style={{ flexDirection: 'row', gap: 6 }}>
      {[0, 1, 2].map((i) => (
        <Animated.View key={i} style={[styles.dot, { opacity: v.interpolate({ inputRange: [0, i, i + 0.5, i + 1, 3], outputRange: [0.35, 0.35, 1, 0.35, 0.35], extrapolate: 'clamp' }) }]} />
      ))}
    </View>
  );
}

function RefChips({ refs, onOpenVisit, compact }: { refs: Ref[]; onOpenVisit: (id: string) => void; compact?: boolean }) {
  if (!refs.length) return null;
  return (
    <View style={[styles.refRow, compact && { marginTop: 6 }]}>
      {refs.slice(0, 12).map((r) => (
        <Pressable
          key={r.visitId}
          onPress={() => onOpenVisit(r.visitId)}
          accessibilityRole="button"
          accessibilityLabel={`打開 ${r.label}`}
          style={({ pressed }) => [styles.refChip, pressed && { opacity: 0.7 }]}
        >
          <Capsule3 l={LIST.chipTL} m={LIST.chipTM} r={LIST.chipTR} cap={16} />
          <Image source={AI.icDoc} style={{ width: 15, height: 15 }} />
          <Txt size={T.tiny + 1} weight="700" color="#CFF7FA">
            {r.label}
          </Txt>
        </Pressable>
      ))}
    </View>
  );
}

function BlockView({
  b,
  msgId,
  index,
  live,
  onOpenVisit,
  onOpenCustomer,
  onFull,
}: {
  b: Block;
  msgId: string;
  index: number;
  live: boolean;
  onOpenVisit: (id: string) => void;
  onOpenCustomer: (id: string) => void;
  onFull: (title: string, text: string) => void;
}) {
  const admin = useContext(AdminMode);
  if (b.kind === 'text') {
    // 補充說明(灰字)不加氣泡,直接放在下方
    if (b.tone === 'muted')
      return (
        <Txt size={T.small} color={C.text2} style={{ lineHeight: 20, paddingLeft: 14 }}>
          {b.text}
        </Txt>
      );
    return (
      <BotBubble>
        <Txt color={b.tone === 'warn' ? '#FF9A93' : C.text} style={{ lineHeight: 22 }}>
          {b.text}
        </Txt>
      </BotBubble>
    );
  }
  if (b.kind === 'lines' && admin) return <AdminLines b={b} onOpenVisit={onOpenVisit} />;
  if (b.kind === 'lines') {
    return (
      <BotBubble>
        {b.title ? (
          <Txt weight="800" style={{ marginBottom: 6, lineHeight: 22 }}>
            {b.title}
          </Txt>
        ) : null}
        {b.lines.map((l, i) => (
          <View key={i} style={styles.bullet}>
            <Txt color="#7FE9F2" style={{ lineHeight: 22 }}>
              •
            </Txt>
            <Txt style={{ flex: 1, lineHeight: 22 }}>
              {l.text}
              {l.refs.length ? <Txt color={C.text3}>{`(${l.refs.map((r) => r.label).join('、')})`}</Txt> : null}
            </Txt>
          </View>
        ))}
        <RefChips refs={b.refs} onOpenVisit={onOpenVisit} />
      </BotBubble>
    );
  }
  if (b.kind === 'customers') {
    return (
      <GlassFrame kind="row" padding={14}>
        {b.items.map((it, i) => (
          <View key={it.customerId} style={[styles.custItem, i > 0 && styles.sepTop]}>
            <Pressable onPress={() => onOpenCustomer(it.customerId)} accessibilityRole="link" hitSlop={4}>
              <Txt weight="800" color="#FFFFFF" style={{ textDecorationLine: 'underline', textDecorationColor: 'rgba(127,233,242,0.5)' }}>
                {it.name}
              </Txt>
            </Pressable>
            <Txt size={T.small} color="#CFE0E4" style={{ marginTop: 2, lineHeight: 20 }}>
              {it.reason}
            </Txt>
            <RefChips refs={it.refs} onOpenVisit={onOpenVisit} />
          </View>
        ))}
      </GlassFrame>
    );
  }
  if (b.kind === 'choices') {
    return (
      <View style={styles.refRow}>
        {b.options.map((o) => (
          <Pressable key={o.label} disabled={!live} onPress={() => chooseOption(o)} accessibilityRole="button" style={({ pressed }) => [styles.choice, { opacity: !live ? 0.45 : pressed ? 0.7 : 1 }]}>
            <Capsule3 l={LIST.chipTL} m={LIST.chipTM} r={LIST.chipTR} cap={18} />
            <Txt size={T.small} weight="800" color="#CFF7FA">
              {o.label}
            </Txt>
          </Pressable>
        ))}
      </View>
    );
  }
  if (b.kind === 'doc') return <DocCard b={b} onFull={onFull} />;
  if (b.kind === 'file') return <FileCard b={b} />;
  if (b.kind === 'confirm') return <ConfirmCard b={b} msgId={msgId} index={index} />;
  return null;
}

// ---------------------------------------------------------------- 後台:回答卡片(設計稿 E)

function AdminLines({ b, onOpenVisit }: { b: Extract<Block, { kind: 'lines' }>; onOpenVisit: (id: string) => void }) {
  const text = [b.title || '', ...b.lines.map((l) => `・${l.text}${l.refs.length ? `(${l.refs.map((r) => r.label).join('、')})` : ''}`)].join('\n');
  const d = new Date();
  const filename = `AI助理回答_${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}_${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}.txt`;
  return (
    <GlassFrame kind="row" padding={14}>
      {b.title ? (
        <Txt weight="800" style={{ marginBottom: 4, lineHeight: 22 }}>
          {b.title}
        </Txt>
      ) : null}
      {b.lines.map((l, i) => (
        <View key={i} style={{ paddingVertical: 8 }}>
          <View style={styles.bullet}>
            <View style={styles.adminDot} />
            <Txt weight="800" style={{ flex: 1, lineHeight: 22 }}>
              {l.text}
            </Txt>
          </View>
          {l.refs.length ? (
            <View style={{ marginLeft: 18 }}>
              <RefChips refs={l.refs} onOpenVisit={onOpenVisit} compact />
            </View>
          ) : null}
        </View>
      ))}
      <View style={[styles.btnRow, { marginTop: 8, paddingTop: 10, borderTopWidth: 1, borderTopColor: 'rgba(0,229,255,0.16)' }]}>
        <SmallBtn
          title="匯出成文件"
          icon={AI.icFull}
          grow={1.4}
          onPress={async () => {
            await saveTextFile(filename, text, 'text/plain');
            audit('export', `AI 助理匯出 ${filename}`);
          }}
        />
        <SmallBtn
          title="複製"
          icon={AI.icCopy}
          onPress={async () => {
            await copyText(text);
            showToast('已複製', 'success');
          }}
        />
      </View>
    </GlassFrame>
  );
}

// ---------------------------------------------------------------- 卡片:文件(週報、匯出內容)

function SmallBtn({ title, icon, onPress, primary, grow = 1 }: { title: string; icon?: ImageSourcePropType; onPress: () => void; primary?: boolean; grow?: number }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={title} style={({ pressed }) => [styles.smallBtn, { flexGrow: grow }, pressed && { opacity: 0.75 }]}>
      {primary ? <Capsule3 l={HOME.btnL} m={HOME.btnM} r={HOME.btnR} cap={40 * (170 / 150)} /> : <Capsule3 l={LIST.fieldL} m={LIST.fieldM} r={LIST.fieldR} cap={40 * (104 / 168)} />}
      {icon ? <Image source={icon} style={{ width: 16, height: 16 }} /> : null}
      <Txt size={T.small} weight="800" color={primary ? '#FFFFFF' : '#CFF7FA'} numberOfLines={1}>
        {title}
      </Txt>
    </Pressable>
  );
}

function DocCard({ b, onFull }: { b: Extract<Block, { kind: 'doc' }>; onFull: (title: string, text: string) => void }) {
  const preview = b.sections.slice(0, 3);
  return (
    <GlassFrame kind="row" padding={14}>
      <View style={styles.cardHead}>
        <Image source={AI.icDoc} style={{ width: 24, height: 24 }} />
        <Txt size={T.h3} weight="800" style={{ flex: 1 }} numberOfLines={2}>
          {b.title}
        </Txt>
      </View>
      {preview.map((sec, i) => (
        <View key={i} style={[{ paddingVertical: 8 }, i > 0 && styles.sepTop]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={styles.secBar} />
            <Txt weight="800" color="#5FF0E4" numberOfLines={1} style={{ flex: 1 }}>
              {sec.title}
            </Txt>
          </View>
          {sec.lines.slice(0, 3).map((l, j) => (
            <Txt key={j} size={T.small} color="#DCE9EC" numberOfLines={2} style={{ marginTop: 4, marginLeft: 12, lineHeight: 20 }}>
              {l.text.startsWith('〔') ? l.text : `・${l.text}`}
            </Txt>
          ))}
          {sec.lines.length > 3 ? (
            <Txt size={T.tiny + 1} color={C.text3} style={{ marginLeft: 12, marginTop: 2 }}>
              還有 {sec.lines.length - 3} 項…
            </Txt>
          ) : null}
        </View>
      ))}
      {b.sections.length > 3 ? (
        <Txt size={T.small} color={C.text3} center style={{ marginTop: 2 }}>
          ⋯ 還有 {b.sections.length - 3} 段
        </Txt>
      ) : null}
      <View style={[styles.btnRow, { marginTop: SP.md }]}>
        <SmallBtn
          title="複製"
          icon={AI.icCopy}
          onPress={async () => {
            await copyText(b.text);
            showToast('已複製', 'success');
          }}
        />
        <SmallBtn
          title="下載 .txt"
          grow={1.45}
          icon={AI.icDownload}
          onPress={async () => {
            await saveTextFile(b.filename, b.text, 'text/plain');
            audit('export', `AI 助理匯出 ${b.filename}`);
          }}
        />
        <SmallBtn title="看全文" onPress={() => onFull(b.title, b.text)} primary />
      </View>
    </GlassFrame>
  );
}

// ---------------------------------------------------------------- 卡片:壓縮檔

function FileCard({ b }: { b: Extract<Block, { kind: 'file' }> }) {
  const [busy, setBusy] = useState(false);
  const download = async () => {
    audit('export', `AI 助理下載 ${b.filename}`);
    if (Platform.OS === 'web' && typeof window !== 'undefined') window.open(b.url, '_blank');
    else await Linking.openURL(b.url);
  };
  // 手機:先下載到 App 暫存區,再開分享選單(可存到「檔案」或傳給別人);網址含登入憑證,不能直接分享連結
  const share = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const dest = new File(Paths.cache, b.filename);
      if (dest.exists) dest.delete();
      const f = await File.downloadFileAsync(b.url, dest);
      audit('export', `AI 助理分享 ${b.filename}`);
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(f.uri, { mimeType: 'application/zip', dialogTitle: b.filename, UTI: 'public.zip-archive' });
    } catch (e) {
      showToast(`下載失敗:${e instanceof Error ? e.message : String(e)}`, 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <GlassFrame kind="row" padding={14}>
      <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
        <Image source={AI.icZip} style={{ width: 56, height: 56 }} />
        <View style={styles.vsep} />
        <View style={{ flex: 1 }}>
          <Txt weight="800" numberOfLines={2}>
            {b.filename}
          </Txt>
          <Txt size={T.small} color={C.text2} style={{ marginTop: 4 }}>
            {b.summary}
          </Txt>
          {b.warn ? (
            <View style={{ flexDirection: 'row', gap: 6, marginTop: 6, alignItems: 'flex-start' }}>
              <Image source={AI.icWarn} style={{ width: 16, height: 16, marginTop: 2 }} />
              <Txt size={T.small} color="#FFC24D" style={{ flex: 1, lineHeight: 20 }}>
                {b.warn}
              </Txt>
            </View>
          ) : null}
        </View>
      </View>
      <View style={[styles.btnRow, { marginTop: SP.md }]}>
        {Platform.OS !== 'web' ? <SmallBtn title={busy ? '下載中…' : '分享'} icon={AI.icShare} onPress={share} /> : null}
        <SmallBtn title="下載" icon={AI.icDownload} onPress={download} primary />
      </View>
    </GlassFrame>
  );
}

// ---------------------------------------------------------------- 卡片:確認修改

function Highlighted({ text, hl }: { text: string; hl: string }) {
  const at = hl ? text.indexOf(hl) : -1;
  if (at < 0) return <Txt weight="800">{text}</Txt>;
  return (
    <Txt weight="800">
      {text.slice(0, at)}
      <Txt weight="800" color="#FF9F2E">
        {hl}
      </Txt>
      {text.slice(at + hl.length)}
    </Txt>
  );
}

function ConfirmRow({ it, disabled, onToggle }: { it: ConfirmItem; disabled: boolean; onToggle: () => void }) {
  return (
    <Pressable onPress={onToggle} disabled={disabled} accessibilityRole="checkbox" accessibilityState={{ checked: it.checked }} style={styles.cfRow}>
      <Image source={it.checked ? HOME_UI.cbOn : HOME_UI.cbOff} style={{ width: 28, height: 28, opacity: disabled && !it.checked ? 0.4 : 1 }} />
      <View style={{ flex: 1 }}>
        <Txt size={T.small} weight="700" color="#CFE0E4">
          {it.label}
        </Txt>
        <Txt size={T.small} color={C.text3} style={{ textDecorationLine: 'line-through', marginTop: 4, lineHeight: 20 }}>
          {it.before}
        </Txt>
        <View style={{ flexDirection: 'row', gap: 6, marginTop: 2 }}>
          <Txt color="#7FE9F2">→</Txt>
          <View style={{ flex: 1 }}>
            <Highlighted text={it.after} hl={it.highlight} />
          </View>
        </View>
      </View>
    </Pressable>
  );
}

function ConfirmCard({ b, msgId, index }: { b: Extract<Block, { kind: 'confirm' }>; msgId: string; index: number }) {
  const done = b.status !== 'pending';
  const n = b.groups.reduce((k, g) => k + g.items.filter((x) => x.checked).length, 0);
  return (
    <GlassFrame kind="row" padding={14}>
      <View style={styles.cardHead}>
        <Image source={CAL.icPencil} style={{ width: 22, height: 22 }} />
        <View style={styles.vsepS} />
        <Txt size={T.h3} weight="800" style={{ flex: 1 }}>
          {b.title}
        </Txt>
        {done ? (
          <Txt size={T.small} weight="800" color={b.status === 'applied' ? '#5FF0E4' : C.text3}>
            {b.status === 'applied' ? '已修改' : '已取消'}
          </Txt>
        ) : null}
      </View>
      {b.groups.map((g) => (
        <View key={g.visitId} style={{ marginTop: 6 }}>
          {b.groups.length > 1 || g.label.includes('已入庫') ? (
            <Txt size={T.small} weight="800" color="#FFB066" style={{ marginBottom: 2 }}>
              {g.label}
            </Txt>
          ) : null}
          {g.items.map((it, i) => (
            <View key={it.id} style={i > 0 ? styles.sepTop : undefined}>
              <ConfirmRow it={it} disabled={done} onToggle={() => toggleConfirmItem(msgId, index, it.id)} />
            </View>
          ))}
        </View>
      ))}
      {!done ? (
        <View style={[styles.btnRow, { marginTop: SP.md }]}>
          <SmallBtn title="取消" onPress={() => cancelCorrections(msgId, index)} />
          <SmallBtn title={n ? `確認修改(${n})` : '請勾選要改的地方'} onPress={() => n && confirmCorrections(msgId, index)} primary />
        </View>
      ) : null}
      {b.note ? (
        <Txt size={T.tiny + 1} color={C.text3} center style={{ marginTop: 10 }}>
          {b.note}
        </Txt>
      ) : null}
    </GlassFrame>
  );
}

// ---------------------------------------------------------------- 輸入列:打字或按住麥克風說話

function InputBar({ busy, bottomPad, admin }: { busy: boolean; bottomPad: number; admin: boolean }) {
  const [text, setText] = useState('');
  const [voice, setVoice] = useState<'' | 'rec' | 'asr'>('');
  const rec = useRecorder();
  const send = () => {
    if (!text.trim() || busy) return;
    sendMessage(text);
    setText('');
  };
  const startVoice = async () => {
    if (busy || voice) return;
    if (await rec.start()) setVoice('rec');
  };
  const stopVoice = async () => {
    if (voice !== 'rec') return;
    const r = await rec.stop();
    if (!r.uri || r.durationMs < 700) {
      setVoice('');
      showToast('請按住麥克風說話,說完再放開', 'info');
      return;
    }
    setVoice('asr');
    try {
      const t = await remoteTranscribeShort(r.uri);
      if (t) setText((x) => (x ? `${x} ${t}` : t));
      else showToast('沒有聽到內容,請再說一次', 'info');
    } catch (e) {
      showToast(e instanceof Error ? e.message : String(e), 'error');
    } finally {
      setVoice('');
    }
  };
  return (
    <View style={[styles.inputWrap, { paddingBottom: SP.sm + bottomPad }]}>
      <View style={styles.inputBar}>
        <Capsule3 l={LIST.fieldL} m={LIST.fieldM} r={LIST.fieldR} cap={58 * (104 / 168)} />
        {!admin ? (
          <Pressable onPressIn={startVoice} onPressOut={stopVoice} disabled={busy} accessibilityRole="button" accessibilityLabel="按住說話" style={[styles.micBtn, voice === 'rec' && styles.micOn]}>
            <Image source={AI.icMic} style={{ width: 24, height: 24, tintColor: voice === 'rec' ? '#FF9F2E' : undefined }} />
          </Pressable>
        ) : null}
        {!admin ? <View style={styles.vsepS} /> : null}
        <TextInput
          value={voice === 'rec' ? '' : text}
          onChangeText={setText}
          placeholder={voice === 'rec' ? '錄音中,說完放開…' : voice === 'asr' ? '轉文字中…' : admin ? '問全組的拜訪紀錄,或要求匯出檔案…' : '輸入或按住麥克風說話…'}
          placeholderTextColor={voice ? '#FFB066' : C.text3}
          style={[styles.input, admin && { paddingLeft: 10 }]}
          editable={!voice}
          onSubmitEditing={send}
          returnKeyType="send"
          blurOnSubmit={false}
          multiline={false}
        />
        <Pressable
          onPress={send}
          disabled={busy || !text.trim()}
          accessibilityRole="button"
          accessibilityLabel="送出"
          style={({ pressed }) => ({ opacity: busy || !text.trim() ? 0.55 : pressed ? 0.8 : 1, transform: [{ scale: pressed ? 0.94 : 1 }] })}
        >
          <Image source={AI.send} style={{ width: 48, height: 48 }} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  list: { padding: SP.lg, paddingBottom: SP.md, gap: SP.md },
  userRow: { alignItems: 'flex-end' },
  userBubble: { maxWidth: '86%', minHeight: 46, paddingLeft: 20, paddingRight: 22, paddingTop: 11, paddingBottom: 15 },
  botRow: { flexDirection: 'row', gap: 2, alignItems: 'flex-start' },
  avatar: { width: 42, height: 42, borderRadius: 12, overflow: 'hidden', borderWidth: 1.5, borderColor: 'rgba(0,229,255,0.55)', backgroundColor: '#04161C' },
  botBubble: { alignSelf: 'flex-start', maxWidth: '100%', minHeight: 54, paddingLeft: 26, paddingRight: 19, paddingTop: 15, paddingBottom: 16 },
  bullet: { flexDirection: 'row', gap: 8, marginTop: 4 },
  adminDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: '#3FF2FF', marginTop: 7, shadowColor: '#3FF2FF', shadowOpacity: 0.9, shadowRadius: 5 },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: '#3FF2FF' },
  refRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  refChip: { height: 32, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14 },
  choice: { height: 38, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18 },
  custItem: { paddingVertical: 8 },
  sepTop: { borderTopWidth: 1, borderTopColor: 'rgba(0,229,255,0.16)' },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: 'rgba(0,229,255,0.18)' },
  secBar: { width: 3, height: 16, borderRadius: 2, backgroundColor: '#3FF2FF' },
  btnRow: { flexDirection: 'row', gap: 10 },
  smallBtn: { flexBasis: 0, height: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingHorizontal: 8 },
  vsep: { width: 1, alignSelf: 'stretch', backgroundColor: 'rgba(0,229,255,0.25)' },
  vsepS: { width: 1, height: 22, backgroundColor: 'rgba(0,229,255,0.35)' },
  cfRow: { flexDirection: 'row', gap: 12, paddingVertical: 10, alignItems: 'flex-start' },
  example: { height: 48, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 22, gap: 10 },
  suggest: { paddingHorizontal: SP.lg, paddingVertical: 6, gap: 8 },
  sugChip: { height: 36, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16 },
  inputWrap: { paddingHorizontal: SP.md, paddingTop: 4 },
  inputBar: { height: 58, flexDirection: 'row', alignItems: 'center', paddingLeft: 14, paddingRight: 7, gap: 8 },
  micBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  micOn: { backgroundColor: 'rgba(255,138,31,0.18)' },
  input: { flex: 1, color: C.text, fontSize: 16, paddingVertical: 8, outlineStyle: 'none' as never },
});
