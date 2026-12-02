import React, { useSyncExternalStore } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Txt } from '../ui';
import { ChatView } from './ChatView';
import { AI, LIST, RUI } from '../../assets';
import { Capsule3 } from '../GlassFrame';
import { C, SP, T } from '../../theme';
import { resetChat, useAssistantChat } from '../../services/assistant/store';

/** 側欄開關(後台頁面也要知道:側欄打開時行事曆等頁面要讓出寬度) */
let panelOpen = false;
const panelSubs = new Set<() => void>();
export const PANEL_W = 420;
export function setAssistantPanel(open: boolean) {
  panelOpen = open;
  panelSubs.forEach((f) => f());
}
export function useAssistantPanelOpen(): boolean {
  return useSyncExternalStore(
    (f) => {
      panelSubs.add(f);
      return () => panelSubs.delete(f);
    },
    () => panelOpen,
    () => panelOpen,
  );
}

/** 後台 AI 助理側欄:問全組的拜訪紀錄、週報、匯出;點出處打開拜訪報告與審閱 */
export function AssistantPanel({ onClose, full }: { onClose: () => void; full?: boolean }) {
  const chat = useAssistantChat();
  return (
    <View style={[styles.panel, full && styles.full]}>
      <View style={styles.head}>
        <View style={styles.avatar}>
          <Image source={AI.avatar} style={{ width: '100%', height: '100%' }} />
        </View>
        <View style={{ flex: 1 }}>
          <Txt size={T.h2} weight="800">
            AI 助理
          </Txt>
          <Image source={RUI.titleGlow} style={{ width: 150, height: 10, marginTop: 1, marginLeft: -20 }} resizeMode="stretch" />
        </View>
        <Pressable
          onPress={resetChat}
          disabled={chat.busy || !chat.msgs.length}
          accessibilityRole="button"
          accessibilityLabel="新對話"
          style={({ pressed }) => [styles.pill, { opacity: chat.busy || !chat.msgs.length ? 0.4 : pressed ? 0.7 : 1 }]}
        >
          <Capsule3 l={LIST.fieldL} m={LIST.fieldM} r={LIST.fieldR} cap={38 * (104 / 168)} />
          <Txt size={T.small} weight="800" color="#DDF6F8">
            ⊕ 新對話
          </Txt>
        </Pressable>
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="關閉 AI 助理" style={({ pressed }) => [styles.pill, pressed && { opacity: 0.7 }]}>
          <Capsule3 l={LIST.fieldL} m={LIST.fieldM} r={LIST.fieldR} cap={38 * (104 / 168)} />
          <Txt size={T.small} weight="800" color="#DDF6F8">
            ✕ 關閉
          </Txt>
        </Pressable>
      </View>
      <ChatView isAdmin onOpenVisit={(id) => router.push(`/admin/review/${id}`)} onOpenCustomer={(id) => router.push(`/customer/${id}`)} />
    </View>
  );
}

/** 後台頁首的「AI 助理」按鈕(打開/關閉側欄) */
export function AssistantToggle({ open, onPress, compact }: { open: boolean; onPress: () => void; compact?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={open ? '關閉 AI 助理' : '打開 AI 助理'}
      style={({ pressed }) => [styles.toggle, open && styles.toggleOn, pressed && { opacity: 0.8 }]}
    >
      <View>
        <Image source={AI.orb} style={{ width: 26, height: 26 }} />
        {compact ? (
          <View pointerEvents="none" style={styles.orbLabel}>
            <Txt size={10} weight="700" color="rgba(225,238,242,0.55)" style={styles.orbLabelTxt}>
              AI
            </Txt>
          </View>
        ) : null}
      </View>
      {!compact ? (
        <Txt size={T.small} weight="800" color={open ? '#FFFFFF' : '#CFF7FA'}>
          AI 助理
        </Txt>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  panel: {
    width: PANEL_W,
    borderLeftWidth: 1.5,
    borderLeftColor: 'rgba(0,229,255,0.4)',
    backgroundColor: 'rgba(5,22,29,0.94)',
    shadowColor: '#00E5FF',
    shadowOpacity: 0.25,
    shadowRadius: 14,
    shadowOffset: { width: -2, height: 0 },
  },
  full: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, width: undefined, borderLeftWidth: 0, zIndex: 20 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: SP.lg, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.lineSoft },
  avatar: { width: 44, height: 44, borderRadius: 10, overflow: 'hidden', borderWidth: 1.2, borderColor: 'rgba(0,229,255,0.55)' },
  pill: { height: 38, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  round: { width: 36, height: 36, borderRadius: 18, borderWidth: 1.2, borderColor: 'rgba(0,229,255,0.55)', backgroundColor: 'rgba(6,30,38,0.85)', alignItems: 'center', justifyContent: 'center' },
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 38,
    paddingLeft: 6,
    paddingRight: 14,
    borderRadius: 19,
    borderWidth: 1.2,
    borderColor: 'rgba(0,229,255,0.5)',
    backgroundColor: 'rgba(6,30,38,0.8)',
    marginRight: SP.md,
  },
  orbLabel: { position: 'absolute', left: 0, top: 0, width: 26, height: 26, alignItems: 'center', justifyContent: 'center' },
  orbLabelTxt: { lineHeight: 12, textShadowColor: 'rgba(0,229,255,0.45)', textShadowRadius: 3, textShadowOffset: { width: 0, height: 0 } },
  toggleOn: { borderColor: '#FFB066', backgroundColor: 'rgba(232,115,15,0.35)', shadowColor: '#FF8A1F', shadowOpacity: 0.6, shadowRadius: 8 },
});
