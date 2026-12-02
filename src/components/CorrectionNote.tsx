import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Txt } from './ui';
import { Capsule3 } from './GlassFrame';
import { SCHED } from '../assets';
import { C, T } from '../theme';
import { useAppState } from '../store/store';
import { userById } from '../store/selectors';
import type { Visit } from '../types';

/** 報告裡被「AI 助理一句話更正」改過的內容:標「業務更正」+ 誰、何時改、原本是什麼(主管審閱看得到) */
export function CorrectionNote({ v, text }: { v?: Visit; text?: string }) {
  const s = useAppState();
  if (!v?.corrections?.length || !text) return null;
  const c = [...v.corrections].reverse().find((x) => x.after === text);
  if (!c) return null;
  const d = new Date(c.at);
  return (
    <View style={styles.row}>
      <View style={styles.tag}>
        <Capsule3 l={SCHED.chipYL} m={SCHED.chipYM} r={SCHED.chipYR} cap={13} />
        <Txt size={11} weight="800" color="#FFD84D">
          業務更正
        </Txt>
      </View>
      <Txt size={T.tiny + 1} color={C.text3} style={{ flexShrink: 1 }}>
        {userById(s, c.by)?.name || ''} {d.getMonth() + 1}/{d.getDate()} 更正{c.oldValue ? `,原為 ${c.oldValue}` : `,原為「${c.before}」`}
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  tag: { height: 22, justifyContent: 'center', paddingHorizontal: 10 },
});
