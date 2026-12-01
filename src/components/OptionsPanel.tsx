import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { confirmDialog } from './Dialog';
import { Panel } from './admin';
import { Button, Chip, Field, Row, Txt } from './ui';
import { C, SP, T } from '../theme';
import { useAppState } from '../store/store';
import { updateSettings } from '../store/actions';
import { OPTION_META, optionsOf } from '../store/options';
import type { OptionKey } from '../types';

function OptionList({ title, hint, items, defaults, onChange, placeholder }: { title: string; hint: string; items: string[]; defaults: string[]; onChange: (x: string[]) => void; placeholder: string }) {
  const [t, setT] = useState('');
  const changed = items.length !== defaults.length || items.some((x, i) => x !== defaults[i]);
  // 移除前先確認,避免誤觸就不見
  const remove = async (x: string) => {
    const ok = await confirmDialog({ title: `移除「${x}」?`, message: `從「${title}」選項中移除。已填寫此選項的客戶資料不受影響;之後可用「恢復預設」找回。`, ok: '移除', danger: true });
    if (ok) onChange(items.filter((y) => y !== x));
  };
  const restore = async () => {
    const ok = await confirmDialog({ title: `恢復「${title}」預設選項?`, message: '會換回哈鏌正式分類／系統預設清單,你自行新增的選項會被移除。', ok: '恢復預設' });
    if (ok) onChange([...defaults]);
  };
  return (
    <View style={{ marginBottom: SP.lg }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Txt weight="700">{title}</Txt>
        {changed ? (
          <Pressable onPress={restore} hitSlop={8} accessibilityRole="button">
            <Txt size={T.small} weight="700" color={C.teal}>
              ↺ 恢復預設
            </Txt>
          </Pressable>
        ) : null}
      </Row>
      <Txt size={T.small} color={C.text2} style={{ marginBottom: SP.sm }}>
        {hint}
      </Txt>
      <Row style={{ flexWrap: 'wrap', marginBottom: SP.sm }}>
        {items.length === 0 ? (
          <Txt size={T.small} color={C.yellow}>
            目前沒有任何選項,表單會無法選擇。可按右上「恢復預設」或在下方新增。
          </Txt>
        ) : null}
        {items.map((x) => (
          <Chip key={x} label={`${x} ✕`} tone="teal" onPress={() => remove(x)} />
        ))}
      </Row>
      <Row gap={SP.sm}>
        <View style={{ flex: 1 }}>
          <Field value={t} onChangeText={setT} placeholder={placeholder} style={{ marginBottom: 0 }} />
        </View>
        <Button
          title="加入"
          small
          full={false}
          disabled={!t.trim() || items.includes(t.trim())}
          onPress={() => {
            onChange([...items, t.trim()]);
            setT('');
          }}
        />
      </Row>
    </View>
  );
}

/** 客戶資料選項:哈鏌提供正式清單前先用暫定值,主管可在這裡增刪 */
export function CustomerOptionsPanel() {
  const s = useAppState();
  const keys: (OptionKey | 'industries' | 'categories')[] = ['industries', 'customerTypes', 'products', 'categories', 'identities', 'employeeScales', 'contactRoles', 'machineBrands', 'automationProcesses'];
  const change = (k: OptionKey | 'industries' | 'categories', x: string[]) => {
    if (k === 'industries') updateSettings({ industryOptions: x });
    else if (k === 'categories') updateSettings({ customerCategories: x });
    else updateSettings({ options: { ...s.settings.options, [k]: x } });
  };
  return (
    <Panel title="客戶資料選項">
      <Txt size={T.small} color={C.text2} style={{ marginBottom: SP.md }}>
        客戶檔案與聯絡人表單的下拉選項。移除選項不會影響已填寫的客戶;客戶類型、所屬產業、射出機廠牌已套用哈鏌正式分類。
      </Txt>
      {keys.map((k) => (
        <OptionList key={k} title={OPTION_META[k].label} hint={OPTION_META[k].hint} items={optionsOf(s, k)} defaults={OPTION_META[k].defaults} onChange={(x) => change(k, x)} placeholder={`新增${OPTION_META[k].label}`} />
      ))}
    </Panel>
  );
}
