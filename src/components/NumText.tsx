import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { Txt } from './ui';
import { C } from '../theme';

// 數字(噸數、台數、金額、日期、電話…)是語音辨識最容易聽錯的地方。
// 確認頁把摘要、客戶資料更新建議、題庫回覆裡的數字標成黃字;業務點開該項即可對照原文、播錄音、直接修改。

const UNIT = '個月|小時|分鐘|萬元|億元|千元|月底|月初|月中|月前|噸|台|萬|億|元|月|日|號|週|天|年|秒|成|倍|%|%|人|位|組|套|部(?!分)|片|顆';
const NUM_RE = new RegExp(
  `Q[1-4]|(?:週|禮拜|星期)[一二三四五六日天]|\\d+(?:[.,:/／~-]\\d+)*(?:\\s*(?:${UNIT})|T(?![A-Za-z]))?|[一二兩三四五六七八九十][一二兩三四五六七八九十百千萬]*\\s*(?:${UNIT})`,
  'g',
);

/** 把文字拆成「一般文字/數字」片段 */
export function splitNumbers(text: string): { t: string; num: boolean }[] {
  const out: { t: string; num: boolean }[] = [];
  let last = 0;
  for (const m of text.matchAll(NUM_RE)) {
    const i = m.index ?? 0;
    if (i > last) out.push({ t: text.slice(last, i), num: false });
    out.push({ t: m[0], num: true });
    last = i + m[0].length;
  }
  if (last < text.length) out.push({ t: text.slice(last), num: false });
  return out;
}

export const hasNumber = (text?: string) => !!text && splitNumbers(text).some((p) => p.num);

/** 數字標黃的文字;highlight=false 時就是一般文字(拜訪詳情、主管審閱等唯讀畫面不標) */
export function NumText({ text, highlight = true, ...rest }: { text: string; highlight?: boolean } & Omit<React.ComponentProps<typeof Txt>, 'children'>) {
  if (!highlight) return <Txt {...rest}>{text}</Txt>;
  return (
    <Txt {...rest}>
      {splitNumbers(text).map((p, i) =>
        p.num ? (
          <Text key={i} style={styles.num}>
            {p.t}
          </Text>
        ) : (
          <React.Fragment key={i}>{p.t}</React.Fragment>
        ),
      )}
    </Txt>
  );
}

const styles = StyleSheet.create({
  num: { color: C.yellow, fontWeight: '700' },
});
