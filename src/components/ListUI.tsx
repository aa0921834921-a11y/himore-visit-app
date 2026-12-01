import React from 'react';
import { Image, ImageSourcePropType, Platform, Pressable, StyleProp, StyleSheet, TextInput, View, ViewStyle } from 'react-native';
import { HOME, HOME_UI, LIST, RUI, SCHED } from '../assets';
import { C, SP, T } from '../theme';
import { Txt } from './ui';
import { Capsule3, GlassFrame } from './GlassFrame';

// 客戶頁等清單頁的元件,全部使用 GPT 設計稿的素材:
// 膠囊框與標籤是「左端/中段/右端」三段拼接,寬度任意都不變形。

/** 三段拼接的膠囊底圖(對齊像素,不留縫) */
function Capsule(props: { l: ImageSourcePropType; m: ImageSourcePropType; r: ImageSourcePropType; cap: number }) {
  return <Capsule3 {...props} />;
}

/** 頁面標題:橘色豎線+標題,右邊可放按鈕 */
export function PageHead({ title, right, small }: { title: string; right?: React.ReactNode; small?: boolean }) {
  return (
    <View style={styles.head}>
      <Image source={HOME_UI.titleBar} style={small ? { width: 5, height: 24 } : { width: 6, height: 30 }} />
      <Txt size={small ? T.h2 : T.h1} weight="800" style={{ flex: 1, marginLeft: SP.sm }}>
        {title}
      </Txt>
      {right}
    </View>
  );
}

/** 圓形新增按鈕(青色發光圈) */
export function AddButton({ onPress, label }: { onPress: () => void; label: string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={8}>
      {({ pressed }) => <Image source={LIST.btnAdd} style={{ width: 44, height: 44, opacity: pressed ? 0.75 : 1, transform: [{ scale: pressed ? 0.94 : 1 }] }} />}
    </Pressable>
  );
}

/** 搜尋欄:玻璃膠囊框+放大鏡 */
export function GlassSearch({ value, onChangeText, placeholder, style }: { value: string; onChangeText: (t: string) => void; placeholder: string; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.field, style]}>
      <Capsule l={LIST.fieldL} m={LIST.fieldM} r={LIST.fieldR} cap={FIELD_CAP} />
      <Image source={LIST.icSearch} style={{ width: 20, height: 20 }} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor="#8FA5AC"
        style={styles.input}
        returnKeyType="search"
        accessibilityLabel={placeholder}
      />
    </View>
  );
}

/** 切換列:玻璃膠囊底,選中的一邊是橘色膠囊 */
export function GlassSegment<V extends string>({
  value,
  onChange,
  options,
  style,
  compact,
}: {
  value: V;
  onChange: (v: V) => void;
  options: { value: V; label: string; icon?: ImageSourcePropType }[];
  style?: StyleProp<ViewStyle>;
  /** 選項多(例如 5 個分頁)時用小字、不顯示分隔線 */
  compact?: boolean;
}) {
  return (
    <View style={[styles.field, { paddingHorizontal: 6, gap: 0 }, style]}>
      <Capsule l={LIST.fieldL} m={LIST.fieldM} r={LIST.fieldR} cap={FIELD_CAP} />
      {options.map((o, i) => {
        const on = o.value === value;
        return (
          <React.Fragment key={o.value}>
            {i > 0 && !compact ? <View style={styles.segSep} /> : null}
            <Pressable style={styles.seg} onPress={() => onChange(o.value)} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={o.label}>
              {on ? <Capsule l={HOME.btnL} m={HOME.btnM} r={HOME.btnR} cap={compact ? 26 : 44 * (170 / 150)} /> : null}
              {o.icon ? <Image source={o.icon} style={{ width: 20, height: 20, tintColor: on ? '#FFFFFF' : '#DDE7EA' }} /> : null}
              <Txt size={compact ? T.small : T.body} weight="800" color={on ? C.white : '#DDE7EA'} numberOfLines={1}>
                {o.label}
              </Txt>
            </Pressable>
          </React.Fragment>
        );
      })}
    </View>
  );
}

type ChipTone = 'orange' | 'teal' | 'red' | 'yellow';
const CHIP: Record<ChipTone, { l: ImageSourcePropType; m: ImageSourcePropType; r: ImageSourcePropType; color: string }> = {
  orange: { l: LIST.chipOL, m: LIST.chipOM, r: LIST.chipOR, color: '#FFC062' },
  teal: { l: LIST.chipTL, m: LIST.chipTM, r: LIST.chipTR, color: '#5FF0E4' },
  red: { l: LIST.chipRL, m: LIST.chipRM, r: LIST.chipRR, color: '#FFFFFF' },
  yellow: { l: SCHED.chipYL, m: SCHED.chipYM, r: SCHED.chipYR, color: '#FFD84D' },
};

/** 發光標籤:橘(複訪)、青(初次)、紅(避免事項) */
export function GlowChip({ tone, label, icon, dot }: { tone: ChipTone; label: string; icon?: ImageSourcePropType; dot?: boolean }) {
  const t = CHIP[tone];
  return (
    <View style={styles.chip}>
      <Capsule l={t.l} m={t.m} r={t.r} cap={20} />
      {icon ? <Image source={icon} style={{ width: 15, height: 15, tintColor: tone === 'teal' ? t.color : undefined }} /> : null}
      {dot ? <View style={styles.dot} /> : null}
      <Txt size={T.small} weight="800" color={t.color}>
        {label}
      </Txt>
    </View>
  );
}

/** 客戶卡片:玻璃框+頭像框(公司名稱第一個字)+名稱/最近拜訪+右側標籤;右下角橘色光暈 */
export function CustomerCard({
  name,
  sub,
  right,
  onPress,
  icon,
  chevron,
  subIcon = true,
  badge,
}: {
  name: string;
  sub: string;
  right?: React.ReactNode;
  onPress: () => void;
  /** 有給就用這張圖代替頭像框(例如未指定客戶) */
  icon?: ImageSourcePropType;
  chevron?: boolean;
  subIcon?: boolean;
  /** 放在公司名稱同一行右邊的標籤(不會擠到下面的日期) */
  badge?: React.ReactNode;
}) {
  const initial = name.replace(/^\d{1,2}:\d{2}\s*/, '').trim().charAt(0) || '?';
  return (
    <GlassFrame kind="big" padding={12} style={{ marginBottom: SP.md + 6 }} onPress={onPress} overlay={<Image source={LIST.glowBR} style={styles.glow} resizeMode="stretch" />}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View style={styles.avatar}>
          {icon ? (
            <Image source={icon} style={{ width: 52, height: 52 }} />
          ) : (
            <>
              <Image source={LIST.avatarRing} style={{ position: 'absolute', left: 0, top: 0, width: 56, height: 56 }} />
              <Txt size={22} weight="800" color="#EAF6F8">
                {initial}
              </Txt>
            </>
          )}
        </View>
        {/* 直立的分隔光線(把水平光線轉 90 度) */}
        <View style={styles.vline}>
          <Image source={LIST.divider} style={styles.vlineImg} resizeMode="stretch" />
        </View>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Txt size={T.h3} weight="800" numberOfLines={1} style={{ flex: 1 }}>
              {name}
            </Txt>
            {badge}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
            {subIcon ? <Image source={LIST.icCalendar} style={{ width: 15, height: 15 }} /> : null}
            <Txt size={T.small} color={C.text2} numberOfLines={1}>
              {sub}
            </Txt>
          </View>
        </View>
        {right}
        {chevron ? <Image source={HOME_UI.chevron} style={{ width: 16, height: 16, marginLeft: SP.sm, opacity: 0.85 }} /> : null}
      </View>
    </GlassFrame>
  );
}

/** 資料更新時間:兩側分隔光線+重新整理圖示 */
export function UpdateLine({ text }: { text: string }) {
  return (
    <View style={styles.update}>
      <Image source={LIST.divider} style={styles.hline} resizeMode="stretch" />
      <Image source={LIST.icSync} style={{ width: 16, height: 16 }} />
      <Txt size={T.tiny + 1} color={C.text2}>
        {text}
      </Txt>
      <Image source={LIST.divider} style={styles.hline} resizeMode="stretch" />
    </View>
  );
}

const BIG_H = 60; // 底部大按鈕高度
const FIELD_H = 56; // 膠囊框高度(含外光暈)
const FIELD_CAP = FIELD_H * (104 / 168);
const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', marginTop: SP.md, marginBottom: SP.md },
  selGlow: { position: 'absolute', right: 2, bottom: 0, width: 150, height: FIELD_H * 0.9, opacity: 0.9 },
  selDown: { width: 16, height: 16, transform: [{ rotate: '90deg' }], marginLeft: 4 },
  field: { height: FIELD_H, flexDirection: 'row', alignItems: 'center', gap: SP.sm, paddingHorizontal: 22, marginHorizontal: -4 },
  // 網頁版點進輸入框時不要出現瀏覽器預設的方框
  input: { flex: 1, minWidth: 0, width: 10, color: C.text, fontSize: T.body, paddingVertical: 0, height: 40, ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null) },
  seg: { flex: 1, height: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  segSep: { width: 1, height: 26, backgroundColor: 'rgba(0,229,255,0.25)' },
  chip: { height: 32, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 14, alignSelf: 'flex-end' },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#FF5252' },
  avatar: { width: 56, height: 56, alignItems: 'center', justifyContent: 'center' },
  vline: { width: 2, height: 50, marginHorizontal: SP.md },
  vlineImg: { position: 'absolute', width: 50, height: 8, left: -24, top: 21, opacity: 0.85, transform: [{ rotate: '90deg' }] },
  // 右下角橘光:弧線貼著卡片右下圓角(圖右側/下方各有一點光暈留白,用負值往外推)
  glow: { position: 'absolute', right: -4, bottom: -7, width: 200, height: 200 * (247 / 600), opacity: 0.9 },
  update: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: SP.lg },
  dchip: { height: 34, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, alignSelf: 'flex-start' },
  big: { height: BIG_H, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 14 },
  bigSep: { width: 1.5, height: 26, backgroundColor: 'rgba(255,255,255,0.55)' },
  sock: { width: 52, height: 52, alignItems: 'center', justifyContent: 'center' },
  rowSep: { width: 1, height: 38, backgroundColor: 'rgba(0,229,255,0.3)', marginHorizontal: SP.md },
  inSep: { width: 1, height: 24, backgroundColor: 'rgba(0,229,255,0.35)', marginHorizontal: 2 },
  hline: { width: 56, height: 10, opacity: 0.6 },
});

/** 標籤框(深色膠囊+銀青邊,首頁「由管理者安排」那種),可放圖示 */
export function DarkChip({ label, icon, style }: { label: string; icon?: ImageSourcePropType; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.dchip, style]}>
      <Capsule l={HOME_UI.chipL} m={HOME_UI.chipM} r={HOME_UI.chipR} cap={18} />
      {icon ? <Image source={icon} style={{ width: 16, height: 16 }} /> : null}
      <Txt size={T.small} weight="800" color="#DDE7EA">
        {label}
      </Txt>
    </View>
  );
}

/** 橘色膠囊標籤(必答題) */
export function OrangeChip({ label, icon }: { label: string; icon?: ImageSourcePropType }) {
  return (
    <View style={styles.dchip}>
      <Capsule l={HOME.btnL} m={HOME.btnM} r={HOME.btnR} cap={34 * (170 / 150)} />
      {icon ? <Image source={icon} style={{ width: 15, height: 15 }} /> : null}
      <Txt size={T.small} weight="800" color={C.white}>
        {label}
      </Txt>
    </View>
  );
}

/** 大橘色按鈕(頁面底部主要動作) */
export function BigOrangeButton({ title, icon, onPress, disabled }: { title: string; icon?: ImageSourcePropType; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={title} style={{ opacity: disabled ? 0.5 : 1 }}>
      {({ pressed }) => (
        <View style={styles.big}>
          <Capsule l={pressed ? HOME.btnPL : HOME.btnL} m={pressed ? HOME.btnPM : HOME.btnM} r={pressed ? HOME.btnPR : HOME.btnR} cap={BIG_H * (170 / 150)} />
          {icon ? <Image source={icon} style={{ width: 30, height: 30, tintColor: '#FFFFFF' }} /> : null}
          {icon ? <View style={styles.bigSep} /> : null}
          <Txt size={22} weight="800" color={C.white} style={{ letterSpacing: 2 }}>
            {title}
          </Txt>
        </View>
      )}
    </Pressable>
  );
}

/** 記錄方式等「可選擇」的清單列:選中時橘色框+橘色底座+右側橘勾,未選中時青色框+右箭頭 */
export function ChoiceRow({ title, sub, icon, on, onPress }: { title: string; sub: string; icon: ImageSourcePropType; on: boolean; onPress: () => void }) {
  return (
    <GlassFrame kind={on ? 'rowOn' : 'row'} padding={10} style={{ marginBottom: SP.md }} onPress={onPress}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }} accessibilityRole="radio" accessibilityState={{ selected: on }}>
        <View style={styles.sock}>
          <Image source={on ? RUI.socketO : RUI.socketT} style={{ position: 'absolute', left: 0, top: 0, width: 52, height: 52 }} />
          <Image source={icon} style={{ width: 30, height: 30 }} />
        </View>
        <View style={styles.rowSep} />
        <View style={{ flex: 1 }}>
          <Txt size={T.h3} weight="800">
            {title}
          </Txt>
          <Txt size={T.small} color={C.text2}>
            {sub}
          </Txt>
        </View>
        {on ? <Image source={RUI.checkO} style={{ width: 28, height: 28 }} /> : <Image source={HOME_UI.chevron} style={{ width: 16, height: 16, opacity: 0.85 }} />}
      </View>
    </GlassFrame>
  );
}

/** 玻璃膠囊輸入框:左邊圖示+分隔線,可選擇顯示/隱藏密碼 */
/** 下拉選擇框(GPT 設計稿):發光膠囊+左圖示+分隔線+文字+往下箭頭,右下角橘光;選了之後可按 ✕ 清除 */
export function GlassSelect({
  icon,
  value,
  placeholder,
  onPress,
  onClear,
  disabled,
  glow = true,
}: {
  icon: ImageSourcePropType;
  value?: string;
  placeholder: string;
  onPress: () => void;
  onClear?: () => void;
  disabled?: boolean;
  glow?: boolean;
}) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={value || placeholder} style={({ pressed }) => [styles.field, { paddingRight: 18, opacity: pressed ? 0.85 : 1 }]}>
      <Capsule l={LIST.fieldL} m={LIST.fieldM} r={LIST.fieldR} cap={FIELD_CAP} />
      {glow ? <Image source={LIST.glowBR} style={styles.selGlow} resizeMode="stretch" pointerEvents="none" /> : null}
      <Image source={icon} style={{ width: 24, height: 24, tintColor: '#EEF3F5' }} />
      <View style={styles.inSep} />
      <Txt size={T.body} weight="800" color={value ? C.text : '#C9D8DC'} numberOfLines={1} style={{ flex: 1 }}>
        {value || placeholder}
      </Txt>
      {value && onClear && !disabled ? (
        <Pressable onPress={onClear} hitSlop={10} accessibilityRole="button" accessibilityLabel="清除">
          <Txt size={18} weight="800" color={C.text2}>
            ✕
          </Txt>
        </Pressable>
      ) : null}
      {!disabled ? <Image source={HOME_UI.chevron} style={styles.selDown} /> : null}
    </Pressable>
  );
}

/** 表單欄位膠囊(GPT 設計稿):圖示|欄位名稱 值/輸入框  右側箭頭或圖示 */
export function GlassFieldRow({ icon, label, children, right, onPress, labelWidth = 66 }: { icon: ImageSourcePropType; label: string; children?: React.ReactNode; right?: React.ReactNode; onPress?: () => void; labelWidth?: number }) {
  const body = (
    <>
      <Capsule l={LIST.fieldL} m={LIST.fieldM} r={LIST.fieldR} cap={FIELD_CAP} />
      <Image source={icon} style={{ width: 22, height: 22, tintColor: '#E6F3F5' }} />
      <View style={styles.inSep} />
      <Txt size={T.small} weight="700" color="#CFE0E4" style={{ width: labelWidth }} numberOfLines={1}>
        {label}
      </Txt>
      <View style={{ flex: 1, minWidth: 0 }}>{children}</View>
      {right}
    </>
  );
  return onPress ? (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [styles.field, { paddingRight: 18, opacity: pressed ? 0.85 : 1 }]}>
      {body}
    </Pressable>
  ) : (
    <View style={[styles.field, { paddingRight: 18 }]}>{body}</View>
  );
}

export function GlassInput({
  icon,
  value,
  onChangeText,
  placeholder,
  secure,
  eye,
  eyeOff,
  error,
  ...rest
}: {
  icon: ImageSourcePropType;
  value: string;
  onChangeText: (t: string) => void;
  placeholder: string;
  secure?: boolean;
  eye?: ImageSourcePropType;
  eyeOff?: ImageSourcePropType;
  error?: boolean;
} & Omit<React.ComponentProps<typeof TextInput>, 'value' | 'onChangeText' | 'placeholder' | 'secureTextEntry'>) {
  const [show, setShow] = React.useState(false);
  return (
    <View style={[styles.field, { paddingRight: secure ? 24 : 22 }]}>
      <Capsule l={LIST.fieldL} m={LIST.fieldM} r={LIST.fieldR} cap={FIELD_CAP} />
      <Image source={icon} style={{ width: 24, height: 24 }} />
      <View style={styles.inSep} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor="#8FA5AC"
        secureTextEntry={secure && !show}
        style={[styles.input, error && { color: '#FFB4B0' }]}
        accessibilityLabel={placeholder}
        {...rest}
      />
      {secure && eye && eyeOff ? (
        <Pressable onPress={() => setShow((x) => !x)} hitSlop={10} accessibilityRole="button" accessibilityLabel={show ? '隱藏密碼' : '顯示密碼'}>
          <Image source={show ? eye : eyeOff} style={{ width: 24, height: 24 }} />
        </Pressable>
      ) : null}
    </View>
  );
}
