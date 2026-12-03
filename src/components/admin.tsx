import React from 'react';
import { Image, Pressable, ScrollView, StyleProp, StyleSheet, View, ViewStyle, useWindowDimensions } from 'react-native';
import { C, R, SP, T } from '../theme';
import { HOME_UI, RUI, type IconName } from '../assets';
import { GlassFrame } from './GlassFrame';
import { Icon, Txt } from './ui';
import { goBack } from '../lib/nav';

export function useWide() {
  const { width } = useWindowDimensions();
  return width >= 900;
}

export interface Col<Rw> {
  key: string;
  title: string;
  width?: number; // 固定寬度;未給則平分
  render: (r: Rw) => React.ReactNode;
  /** 手機卡片:badge=顯示在標題右側;hideOnCard=卡片不顯示 */
  badge?: boolean;
  primary?: boolean;
  hideOnCard?: boolean;
}

export function useNarrow() {
  const { width } = useWindowDimensions();
  return width < 700;
}

function cellNode(v: React.ReactNode, size = T.small) {
  return typeof v === 'string' || typeof v === 'number' ? (
    <Txt size={size} numberOfLines={3}>
      {v}
    </Txt>
  ) : (
    v
  );
}

/** 手機版:每列一張卡片,第一欄當標題,其餘欄位「標題 值」兩欄排列;空值(—)不顯示 */
function CardList<Rw>({
  cols,
  rows,
  keyOf,
  onRowPress,
  empty,
  card,
  accent,
  columns = 1,
}: {
  cols: Col<Rw>[];
  rows: Rw[];
  keyOf: (r: Rw) => string;
  onRowPress?: (r: Rw) => void;
  empty: string;
  card?: (r: Rw) => React.ReactNode;
  accent?: (r: Rw) => string;
  columns?: number;
}) {
  if (!rows.length)
    return (
      <View style={[styles.table, { padding: SP.lg }]}>
        <Txt color={C.text3}>{empty}</Txt>
      </View>
    );
  const first = cols.find((c) => c.primary) || cols[0];
  const rest = cols.filter((c) => c !== first);
  const badges = rest.filter((c) => c.badge && !c.hideOnCard);
  const body = rest.filter((c) => !c.badge && !c.hideOnCard);
  return (
    <View style={columns > 1 ? { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -SP.sm / 2 } : { gap: SP.md }}>
      {rows.map((r) => {
        const a = accent?.(r) || C.teal;
        return (
          // 立體:底下墊一層同色的深色底座(露出下緣 5px),上面是整圈配色外框的卡片;按下時卡片往下壓
          <View key={keyOf(r)} style={columns > 1 ? { width: `${100 / columns}%`, paddingHorizontal: SP.sm / 2, marginBottom: SP.md } : null}>
            <View style={[styles.cardBase, { backgroundColor: a + '59', shadowColor: a }, columns > 1 && { flex: 1 }]}>
              <Pressable disabled={!onRowPress} onPress={() => onRowPress?.(r)} style={({ pressed }) => [styles.card, { borderColor: a }, columns > 1 && { flexGrow: 1 }, pressed && onRowPress ? { transform: [{ translateY: 3 }] } : null]}>
                <View pointerEvents="none" style={styles.cardShine} />
                {card ? (
                  card(r)
                ) : (
                  <>
                    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: SP.sm, marginBottom: 6 }}>
                      <View style={{ flex: 1 }}>
                        {(() => {
                          const v = first.render(r);
                          return typeof v === 'string' || typeof v === 'number' ? <Txt weight="700">{v}</Txt> : v;
                        })()}
                      </View>
                      {badges.map((c) => (
                        <View key={c.key}>{cellNode(c.render(r))}</View>
                      ))}
                    </View>
                    {body.map((c) => {
                      const v = c.render(r);
                      if (v === null || v === undefined || v === '' || v === '—') return null;
                      return (
                        <View key={c.key} style={{ flexDirection: 'row', alignItems: 'flex-start', paddingVertical: 3, gap: SP.sm }}>
                          <Txt size={T.small} color={C.text3} style={{ width: 88 }}>
                            {c.title}
                          </Txt>
                          <View style={{ flex: 1 }}>{cellNode(v)}</View>
                        </View>
                      );
                    })}
                  </>
                )}
              </Pressable>
            </View>
          </View>
        );
      })}
    </View>
  );
}

/** 後台表格:表頭列(D-009)+資料列(D-010);窄螢幕可左右捲動 */
export function AdminTable<Rw>({
  cols,
  rows,
  keyOf,
  onRowPress,
  empty = '沒有資料',
  minWidth = 640,
  card,
  accent,
}: {
  cols: Col<Rw>[];
  rows: Rw[];
  keyOf: (r: Rw) => string;
  onRowPress?: (r: Rw) => void;
  empty?: string;
  /** 手機版自訂卡片內容;沒給就用欄位自動排列 */
  card?: (r: Rw) => React.ReactNode;
  /** 手機卡片外框顏色(#RRGGBB),依狀態配色 */
  accent?: (r: Rw) => string;
  minWidth?: number;
}) {
  const wide = useWide();
  const narrow = useNarrow();
  const { width } = useWindowDimensions();
  const [view, setView] = React.useState<'card' | 'table'>('card');
  if (narrow) return <CardList cols={cols} rows={rows} keyOf={keyOf} onRowPress={onRowPress} empty={empty} card={card} accent={accent} />;
  // 電腦版:有自訂卡片的頁面預設也用卡片(多欄),可切換成表格
  const toggle = card ? (
    <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 6, marginBottom: SP.md }}>
      {(['card', 'table'] as const).map((v) => (
        <Pressable
          key={v}
          onPress={() => setView(v)}
          accessibilityRole="button"
          accessibilityState={{ selected: view === v }}
          style={{ paddingHorizontal: 14, height: 32, borderRadius: 999, justifyContent: 'center', borderWidth: 1, borderColor: view === v ? C.teal : C.line, backgroundColor: view === v ? C.tealDim : 'transparent' }}
        >
          <Txt size={T.small} weight="700" color={view === v ? C.teal : C.text2}>
            {v === 'card' ? '卡片' : '表格'}
          </Txt>
        </Pressable>
      ))}
    </View>
  ) : null;
  if (card && view === 'card')
    return (
      <View>
        {toggle}
        <CardList cols={cols} rows={rows} keyOf={keyOf} onRowPress={onRowPress} empty={empty} card={card} accent={accent} columns={width >= 1500 ? 3 : 2} />
      </View>
    );
  const table = (
    <View style={[styles.table, !wide && { minWidth }]}>
      <View style={styles.head}>
        {cols.map((c) => (
          <View key={c.key} style={[styles.cell, c.width ? { width: c.width } : { flex: 1 }]}>
            <Txt size={T.small} weight="700" color={C.text2}>
              {c.title}
            </Txt>
          </View>
        ))}
      </View>
      {rows.length === 0 ? (
        <View style={{ padding: SP.lg }}>
          <Txt color={C.text3}>{empty}</Txt>
        </View>
      ) : (
        rows.map((r) => (
          <Pressable
            key={keyOf(r)}
            disabled={!onRowPress}
            onPress={() => onRowPress?.(r)}
            style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [styles.row, (pressed || hovered) && onRowPress ? { backgroundColor: 'rgba(20,50,60,0.7)' } : null]}
          >
            {cols.map((c) => (
              <View key={c.key} style={[styles.cell, c.width ? { width: c.width } : { flex: 1 }]}>
                {(() => {
                  const v = c.render(r);
                  return typeof v === 'string' || typeof v === 'number' ? (
                    <Txt size={T.small} numberOfLines={2}>
                      {v}
                    </Txt>
                  ) : (
                    v
                  );
                })()}
              </View>
            ))}
          </Pressable>
        ))
      )}
    </View>
  );
  return (
    <View>
      {toggle}
      {wide ? (
        table
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator>
          {table}
        </ScrollView>
      )}
    </View>
  );
}

export function StatCard({ label, value, sub, tone = 'teal', style }: { label: string; value: string | number; sub?: string; tone?: 'teal' | 'orange' | 'yellow' | 'red'; style?: StyleProp<ViewStyle> }) {
  const color = tone === 'orange' ? C.orange : tone === 'yellow' ? C.yellow : tone === 'red' ? '#FF6B66' : C.teal;
  return (
    <View style={[styles.stat, style]}>
      {/* GPT 小卡片玻璃框 */}
      <GlassFrame kind="mini" padding={14} style={{ flex: 1 }}>
      <Txt size={T.small} weight="700" color={C.text2}>
        {label}
      </Txt>
      <Txt size={28} weight="800" color={color} style={{ marginTop: 4 }}>
        {value}
      </Txt>
      {sub ? (
        <Txt size={T.tiny + 1} color={C.text3}>
          {sub}
        </Txt>
      ) : null}
      </GlassFrame>
    </View>
  );
}

/** 分頁器(C-032 一般 / C-033 選取) */
export function Pager({ page, pages, onChange }: { page: number; pages: number; onChange: (p: number) => void }) {
  if (pages <= 1) return null;
  const nums = Array.from({ length: pages }, (_, i) => i + 1).slice(Math.max(0, page - 3), Math.max(0, page - 3) + 5);
  const btn = (label: string, p: number, on = false, disabled = false) => (
    <Pressable key={label} disabled={disabled} onPress={() => onChange(p)} style={[styles.pageBtn, on && styles.pageOn, disabled && { opacity: 0.35 }]}>
      <Txt size={T.small} weight="700" color={on ? '#04201E' : C.text}>
        {label}
      </Txt>
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', gap: 6, justifyContent: 'center', marginTop: SP.md }}>
      {btn('‹', page - 1, false, page <= 1)}
      {nums.map((n) => btn(String(n), n, n === page))}
      {btn('›', page + 1, false, page >= pages)}
    </View>
  );
}

/** 後台頁面標題;backTo:內頁(審閱、設計訪談)在標題左邊顯示和前台相同的返回鍵,沒有上一頁時回到 backTo */
export function PageTitle({ title, right, backTo }: { title: string; right?: React.ReactNode; backTo?: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: SP.lg, flexWrap: 'wrap', gap: SP.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1 }}>
        {backTo ? (
          <Pressable onPress={() => goBack(backTo)} accessibilityRole="button" accessibilityLabel="返回" hitSlop={8} style={{ marginRight: 6 }}>
            {({ pressed }) => <Image source={RUI.back} style={{ width: 38, height: 38, opacity: pressed ? 0.7 : 1 }} />}
          </Pressable>
        ) : null}
        <Image source={HOME_UI.titleBar} style={{ width: 6, height: 28, marginRight: 6 }} />
        <Txt size={T.h1} weight="800">
          {title}
        </Txt>
      </View>
      {right ? <View style={{ flexDirection: 'row', gap: SP.sm, flexWrap: 'wrap' }}>{right}</View> : null}
    </View>
  );
}

export function Panel({ children, style, title, right }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; title?: string; right?: React.ReactNode }) {
  return (
    <GlassFrame kind="row" padding={14} style={[{ marginBottom: SP.lg + 10, marginTop: 6 }, style]}>
      {title ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: SP.md }}>
          <Txt size={T.h3} weight="700">
            {title}
          </Txt>
          {right}
        </View>
      ) : null}
      {children}
    </GlassFrame>
  );
}

const styles = StyleSheet.create({
  cardBase: {
    borderRadius: 20,
    paddingBottom: 5,
    shadowOpacity: 0.3,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  card: {
    borderWidth: 2,
    borderRadius: 20,
    padding: SP.lg,
    backgroundColor: C.surface2,
    overflow: 'hidden',
  },
  // 卡片上緣一道淡淡的反光,增加浮起感
  cardShine: { position: 'absolute', top: 0, left: 0, right: 0, height: 36, backgroundColor: 'rgba(255,255,255,0.035)' },
  stats: {
    flexDirection: 'row',
    marginTop: SP.md,
    borderRadius: 14,
    backgroundColor: 'rgba(0,0,0,0.25)',
    paddingVertical: 10,
    paddingHorizontal: 4,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  table: { borderWidth: 1, borderColor: C.line, borderRadius: R.md, overflow: 'hidden', backgroundColor: 'rgba(9,33,43,0.92)' },
  head: { flexDirection: 'row', backgroundColor: C.surface2, borderBottomWidth: 1, borderBottomColor: C.metal },
  row: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#3C4D55', minHeight: 46, alignItems: 'center' },
  cell: { paddingHorizontal: SP.md, paddingVertical: 10, justifyContent: 'center' },
  stat: { flex: 1, minWidth: 150, paddingVertical: 9, paddingHorizontal: 9 },
  pageBtn: { minWidth: 34, height: 34, borderRadius: 9, borderWidth: 1, borderColor: C.metal, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(7,27,37,0.95)', paddingHorizontal: 8 },
  pageOn: { backgroundColor: C.teal, borderColor: C.teal },
  panel: { borderWidth: 1, borderColor: C.line, borderRadius: R.lg, padding: SP.lg, backgroundColor: 'rgba(9,33,43,0.85)', marginBottom: SP.lg },
});

/** 手機卡片底部的數字區:凹陷的圓角底,每格有圖示、大數字、小標籤 */
export function CardStats({ items }: { items: { label: string; value: string; unit?: string; color?: string; icon?: IconName }[] }) {
  return (
    <View style={styles.stats}>
      {items.map((it, i) => (
        <View key={it.label} style={{ flex: 1, alignItems: 'center', borderLeftWidth: i ? StyleSheet.hairlineWidth : 0, borderLeftColor: 'rgba(255,255,255,0.12)' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            {it.icon ? <Icon name={it.icon} size={12} color={C.text3} /> : null}
            <Txt size={T.tiny + 1} color={C.text3}>
              {it.label}
            </Txt>
          </View>
          <Txt weight="800" size={T.h2} color={it.color || C.text} numberOfLines={1} style={{ marginTop: 2 }}>
            {it.value}
            {it.unit ? (
              <Txt size={T.tiny + 1} weight="600" color={it.color || C.text2}>
                {' '}
                {it.unit}
              </Txt>
            ) : null}
          </Txt>
        </View>
      ))}
    </View>
  );
}

/** 手機卡片左上角的公司縮寫方塊,顏色跟著客戶狀態 */
export function CardAvatar({ name, tone }: { name: string; tone: 'teal' | 'orange' | 'yellow' | 'gray' }) {
  const t =
    name
      .replace(/(股份)?有限公司|企業社|工業社|公司/g, '')
      .trim()
      .slice(0, 2) || '?';
  const col = { teal: C.teal, orange: '#FF9A40', yellow: C.yellow, gray: '#B9C6CB' }[tone];
  return (
    <View style={{ width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: col + '22', borderWidth: 1, borderColor: col + '66' }}>
      <Txt weight="800" color={col} size={T.body}>
        {t}
      </Txt>
    </View>
  );
}

/** 手機卡片上的小標籤列(產業、產品等),超過 max 個顯示 +N */
export function CardTags({ tags, max = 3 }: { tags: string[]; max?: number }) {
  if (!tags.length) return null;
  const shown = tags.slice(0, max);
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: SP.sm }}>
      {shown.map((t) => (
        <View key={t} style={{ borderWidth: 1, borderColor: C.line, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 2 }}>
          <Txt size={T.tiny + 1} color={C.text2}>
            {t}
          </Txt>
        </View>
      ))}
      {tags.length > max ? (
        <Txt size={T.tiny + 1} color={C.text3} style={{ alignSelf: 'center' }}>
          +{tags.length - max}
        </Txt>
      ) : null}
    </View>
  );
}
