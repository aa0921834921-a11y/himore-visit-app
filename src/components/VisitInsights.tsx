import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button, Card, Chip, Field, IconButton, Row, Segmented, Txt } from './ui';
import { Sheet } from './Sheet';
import { C, R, SP, T } from '../theme';
import { CATEGORIES, FIELD_LABEL, GENERAL_NOTES, INFO_STATUS_LABEL, TARGET_LABEL } from '../store/options';
import { categoriesOf, questionById, visitKindRule } from '../store/selectors';
import { useAppState } from '../store/store';
import { CorrectionNote } from './CorrectionNote';
import { NumText } from './NumText';
import { isAcceptedUpdate } from '../store/actions';
import { uid } from '../lib/util';
import type { AnalysisResult, CategoryItem, CategoryKey, InfoStatus, ProfileUpdate, UpdateTarget, Visit } from '../types';

// 確認頁「摘要」用的區塊:有效/一般拜訪、七大資訊分類、客戶資料更新建議(拜訪詳情與主管審閱以唯讀方式共用)

type Update = (fn: (a: AnalysisResult) => AnalysisResult) => void;
type OpenSource = (ids: string[], title: string) => void;

const STATUS_TONE: Record<InfoStatus, 'teal' | 'yellow' | 'gray'> = { explicit: 'teal', possible: 'yellow', pending: 'gray' };

/** 有效拜訪/一般拜訪(企業規則):必答題只要有一題有回答到就是有效拜訪,自動判定、隨題庫回覆即時更新;
 *  沒有使用題組時才由 AI 依內容判斷,業務可手動修改。接洽情況(未遇窗口等)一律保留。 */
export function VisitKindCard({ v, editable, update }: { v: Visit; editable: boolean; update?: Update }) {
  const s = useAppState();
  const rule = visitKindRule(v);
  const kind = rule.kind;
  const notes = v.ai?.generalNotes || [];
  const codes = rule.answered.map((id) => questionById(s, id)?.code).filter(Boolean);
  const reason = rule.byRule
    ? kind === 'effective'
      ? `必答題有回答到:${codes.join('、') || `${rule.answered.length} 題`}`
      : `必答題都沒有回答到${editable ? '(在「題庫回覆」補上回覆就會變成有效拜訪)' : ''}`
    : editable
      ? '這次沒有使用題組,由 AI 依內容判斷,可修改'
      : '';
  return (
    <Card style={{ marginBottom: SP.md }} tone={kind === 'general' ? 'warn' : 'default'}>
      <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <View style={{ flex: 1, minWidth: 160 }}>
          <Txt size={T.small} weight="700" color={C.teal}>
            拜訪類別
          </Txt>
          {reason ? (
            <Txt size={T.tiny + 1} color={C.text3}>
              {reason}
            </Txt>
          ) : null}
        </View>
        {editable && update && !rule.byRule ? (
          <Segmented
            value={kind}
            onChange={(k) => update((a) => ({ ...a, visitKind: k, generalNotes: k === 'general' && !a.generalNotes?.length ? ['其他接洽情況'] : a.generalNotes || [] }))}
            options={[
              { value: 'effective', label: '有效拜訪' },
              { value: 'general', label: '一般拜訪' },
            ]}
            style={{ width: 200 }}
          />
        ) : (
          <Chip label={kind === 'effective' ? '有效拜訪' : '一般拜訪'} tone={kind === 'effective' ? 'teal' : 'yellow'} />
        )}
      </Row>
      {editable || notes.length ? (
        <Row style={{ flexWrap: 'wrap', marginTop: SP.sm, alignItems: 'center' }} gap={6}>
          <Txt size={T.tiny + 1} color={C.text2}>
            接洽情況
          </Txt>
          {(editable ? GENERAL_NOTES : notes).map((n) => {
            const on = notes.includes(n);
            return (
              <Chip
                key={n}
                label={on ? `✓ ${n}` : n}
                tone={on ? 'orange' : 'gray'}
                onPress={editable && update ? () => update((a) => ({ ...a, generalNotes: on ? notes.filter((x) => x !== n) : [...notes, n] })) : undefined}
              />
            );
          })}
        </Row>
      ) : null}
    </Card>
  );
}

/** 七大資訊分類;每筆可展開看來源、確認狀態、資訊時間、更新位置 */
export function CategoryList({ v, editable, update, onSource, compact }: { v: Visit; editable: boolean; update?: Update; onSource?: OpenSource; compact?: boolean }) {
  const cats = categoriesOf(v);
  const [edit, setEdit] = useState<{ key: CategoryKey; item: CategoryItem; isNew?: boolean } | null>(null);
  const segText = (ids: string[]) => (v.raw.segments || []).filter((sg) => ids.includes(sg.id));
  const save = (key: CategoryKey, item: CategoryItem, remove = false) =>
    update?.((a) => {
      const cur = categoriesOf({ ...v, ai: a });
      const list = cur[key] || [];
      const next = remove ? list.filter((x) => x.id !== item.id) : list.some((x) => x.id === item.id) ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item];
      return { ...a, categories: { ...cur, [key]: next } };
    });

  return (
    <View>
      {CATEGORIES.map((cat, idx) => {
        const items = cats[cat.key] || [];
        if (compact && !items.length) return null;
        return (
          <Card key={cat.key} style={{ marginBottom: SP.sm }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Row gap={8} style={{ flex: 1 }}>
                <View style={styles.no}>
                  <Txt size={T.tiny + 1} weight="700" color={C.teal}>
                    {String(idx + 1).padStart(2, '0')}
                  </Txt>
                </View>
                <View style={{ flex: 1 }}>
                  <Txt weight="700">{cat.title}</Txt>
                  {editable && !compact ? (
                    <Txt size={T.tiny + 1} color={C.text3} numberOfLines={1}>
                      {cat.aspects}
                    </Txt>
                  ) : null}
                </View>
              </Row>
              {editable ? (
                <IconButton
                  name="edit"
                  size={16}
                  color={C.text2}
                  label="新增"
                  onPress={() => setEdit({ key: cat.key, isNew: true, item: { id: uid('ci'), text: '', status: 'explicit', sourceSegmentIds: [] } })}
                />
              ) : null}
            </Row>
            {items.length ? (
              items.map((it) => (
                <Pressable key={it.id} onPress={() => setEdit({ key: cat.key, item: it })} style={({ pressed }) => [styles.item, pressed && { opacity: 0.8 }]}>
                  <NumText size={T.small} text={it.text} highlight={editable} />
                  <CorrectionNote v={v} text={it.text} />
                  {it.aspect || it.infoTime || it.status !== 'explicit' ? (
                    <Row style={{ flexWrap: 'wrap', marginTop: 4 }} gap={4}>
                      {it.aspect ? <Chip label={it.aspect} tone="gray" /> : null}
                      {it.status !== 'explicit' ? <Chip label={INFO_STATUS_LABEL[it.status]} tone={STATUS_TONE[it.status]} /> : null}
                      {it.infoTime ? <Chip label={it.infoTime} tone="gray" icon="calendar" /> : null}
                    </Row>
                  ) : null}
                </Pressable>
              ))
            ) : (
              <Txt size={T.small} color={C.text3} style={{ marginTop: 6 }}>
                未提及
              </Txt>
            )}
          </Card>
        );
      })}

      {edit ? (
        <ItemSheet
          key={edit.item.id}
          title={CATEGORIES.find((x) => x.key === edit.key)?.title || ''}
          item={edit.item}
          isNew={edit.isNew}
          editable={editable}
          quotes={segText(edit.item.sourceSegmentIds)}
          onClose={() => setEdit(null)}
          onSave={(it) => {
            save(edit.key, it);
            setEdit(null);
          }}
          onDelete={() => {
            save(edit.key, edit.item, true);
            setEdit(null);
          }}
          onSource={onSource ? () => onSource(edit.item.sourceSegmentIds, '原文') : undefined}
        />
      ) : null}
    </View>
  );
}

function ItemSheet({
  title,
  item,
  isNew,
  editable,
  quotes,
  onClose,
  onSave,
  onDelete,
  onSource,
}: {
  title: string;
  item: CategoryItem;
  isNew?: boolean;
  editable: boolean;
  quotes: { id: string; text: string; speaker?: string }[];
  onClose: () => void;
  onSave: (it: CategoryItem) => void;
  onDelete: () => void;
  onSource?: () => void;
}) {
  const [f, setF] = useState(item);
  return (
    <Sheet
      visible
      onClose={onClose}
      title={isNew ? `新增:${title}` : title}
      footer={
        editable ? (
          <>
            <Button title="儲存" disabled={!f.text.trim()} onPress={() => onSave({ ...f, text: f.text.trim(), aspect: f.aspect?.trim() || undefined, infoTime: f.infoTime?.trim() || undefined })} />
            {!isNew ? <Button title="刪除這筆" variant="ghost" onPress={onDelete} /> : null}
          </>
        ) : undefined
      }
    >
      <Field label="內容" value={f.text} onChangeText={(t) => setF({ ...f, text: t })} multiline editable={editable} />
      {editable ? (
        <>
          <Txt size={T.small} weight="600" color={C.text2} style={{ marginBottom: 6 }}>
            確認狀態
          </Txt>
          <Segmented
            value={f.status}
            onChange={(st) => setF({ ...f, status: st })}
            options={(['explicit', 'possible', 'pending'] as InfoStatus[]).map((st) => ({ value: st, label: INFO_STATUS_LABEL[st] }))}
            style={{ marginBottom: SP.md }}
          />
        </>
      ) : (
        // 唯讀(拜訪紀錄、主管審閱)展開時也看得到四項:來源、確認狀態、資訊時間、更新位置
        <Row style={{ flexWrap: 'wrap', marginBottom: SP.md }} gap={6}>
          <Chip label={`確認狀態:${INFO_STATUS_LABEL[f.status]}`} tone={STATUS_TONE[f.status]} />
          {f.target ? <Chip label={`更新位置:${TARGET_LABEL[f.target]}`} tone="gray" /> : null}
        </Row>
      )}
      <Row gap={SP.md}>
        <View style={{ flex: 1 }}>
          <Field label="面向" value={f.aspect || ''} onChangeText={(t) => setF({ ...f, aspect: t })} placeholder="例:數量、預算" editable={editable} />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="資訊時間" value={f.infoTime || ''} onChangeText={(t) => setF({ ...f, infoTime: t })} placeholder="例:明年 Q2" editable={editable} />
        </View>
      </Row>
      {editable ? (
        <>
          <Txt size={T.small} weight="600" color={C.text2} style={{ marginBottom: 6 }}>
            更新位置
          </Txt>
          <Row style={{ flexWrap: 'wrap', marginBottom: SP.md }}>
            {(['company', 'factory', 'contact', 'preference'] as UpdateTarget[]).map((t) => (
              <Chip key={t} label={TARGET_LABEL[t]} tone={f.target === t ? 'orange' : 'gray'} onPress={() => setF({ ...f, target: f.target === t ? undefined : t })} />
            ))}
          </Row>
        </>
      ) : null}
      <Txt size={T.small} weight="600" color={C.text2} style={{ marginBottom: 6 }}>
        來源{item.mentionedBy ? `(提及者:${item.mentionedBy})` : ''}
      </Txt>
      {quotes.length ? (
        quotes.map((q) => (
          <View key={q.id} style={styles.quote}>
            <Txt size={T.small} color={C.text2}>
              {q.speaker ? `${q.speaker}:` : ''}「{q.text}」
            </Txt>
          </View>
        ))
      ) : (
        <Txt size={T.small} color={C.text3}>
          {isNew ? '業務手動新增' : '沒有對應的原文'}
        </Txt>
      )}
      {onSource && quotes.length ? <Button title="開啟原文(可播放錄音)" variant="ghost" small icon="folder" onPress={onSource} /> : null}
    </Sheet>
  );
}

type MachineInfo = NonNullable<ProfileUpdate['machine']>;
type ContactInfo = NonNullable<ProfileUpdate['contact']>;
type UpdForm = Record<string, string>;

const machineText = (m: MachineInfo) => [m.brand, m.tonnage ? `${m.tonnage} 噸` : '', m.qty ? `× ${m.qty} 台` : ''].filter(Boolean).join(' ');
const contactText = (ct: ContactInfo) => {
  const sub = [ct.title, ct.department].filter((x) => x && !ct.name.includes(x)).join('/');
  return `${ct.name}${sub ? `(${sub})` : ''}`;
};
/** 聯絡人顯示文字以外的細節(電話、Email 等),讓數字也看得到、核對得到 */
const contactExtra = (u: ProfileUpdate) => (u.contact ? [u.contact.title, u.contact.department, u.contact.phone, u.contact.email].filter((x): x is string => !!x && !u.value.includes(x)).join('|') : '');

const formOf = (u: ProfileUpdate): UpdForm =>
  u.field === 'machine'
    ? { brand: u.machine?.brand || '', tonnage: u.machine?.tonnage || '', qty: u.machine?.qty ? String(u.machine.qty) : '' }
    : u.field === 'contact'
      ? { name: u.contact?.name || u.value, title: u.contact?.title || '', department: u.contact?.department || '', phone: u.contact?.phone || '', email: u.contact?.email || '' }
      : { value: u.value };

/** 修改後的內容;射出機、聯絡人連同結構化欄位一起改(入庫時寫進客戶檔案用的是結構化欄位) */
function patchOf(u: ProfileUpdate, f: UpdForm): Partial<ProfileUpdate> | null {
  const t = (k: string) => (f[k] || '').trim();
  if (u.field === 'machine') {
    const machine: MachineInfo = { brand: t('brand') || undefined, tonnage: t('tonnage').replace(/[^\d.]/g, '') || undefined, qty: Number(t('qty').replace(/\D/g, '')) || undefined };
    return machine.brand || machine.tonnage ? { machine, value: machineText(machine) } : null;
  }
  if (u.field === 'contact') {
    if (!t('name')) return null;
    const contact: ContactInfo = { ...u.contact, name: t('name'), title: t('title') || undefined, department: t('department') || undefined, phone: t('phone') || undefined, email: t('email') || undefined };
    return { contact, value: contactText(contact) };
  }
  return t('value') ? { value: t('value') } : null;
}

/** 客戶資料更新建議:逐筆採用/修改/不採用,入庫時寫進客戶檔案並記錄來源 */
export function ProfileUpdatesCard({ v, editable, update, onSource }: { v: Visit; editable: boolean; update?: Update; onSource?: OpenSource }) {
  const list = v.ai?.profileUpdates || [];
  const [edit, setEdit] = useState<ProfileUpdate | null>(null);
  const [form, setForm] = useState<UpdForm>({});
  if (!list.length) return null;
  const set = (id: string, patch: Partial<ProfileUpdate>) => update?.((a) => ({ ...a, profileUpdates: (a.profileUpdates || []).map((u) => (u.id === id ? { ...u, ...patch } : u)) }));
  const patch = edit ? patchOf(edit, form) : null;
  const input = (k: string, label: string, extra?: Partial<React.ComponentProps<typeof Field>>) => (
    <Field label={label} value={form[k] || ''} onChangeText={(x) => setForm((p) => ({ ...p, [k]: x }))} {...extra} />
  );
  const quotes = edit ? (v.raw.segments || []).filter((sg) => edit.sourceSegmentIds.includes(sg.id)) : [];
  return (
    <Card style={{ marginBottom: SP.md }} tone="accent">
      <Txt size={T.small} weight="700" color={C.teal} style={{ marginBottom: SP.xs }}>
        客戶資料更新建議({list.length})
      </Txt>
      {list.map((u) => {
        const on = isAcceptedUpdate(u);
        const extra = contactExtra(u);
        return (
          <View key={u.id} style={[styles.upd, !on && { opacity: 0.6 }]}>
            <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <View style={{ flex: 1 }}>
                <Txt size={T.tiny + 1} color={C.text3}>
                  {FIELD_LABEL[u.field]}
                </Txt>
                <NumText weight="600" text={u.value} highlight={editable} />
                {extra ? <NumText size={T.small} color={C.text2} text={extra} highlight={editable} /> : null}
              </View>
              {u.status !== 'explicit' ? <Chip label={INFO_STATUS_LABEL[u.status]} tone={STATUS_TONE[u.status]} /> : null}
            </Row>
            <Row style={{ flexWrap: 'wrap', marginTop: 6 }} gap={6}>
              {editable ? (
                <>
                  <Chip label={on ? '✓ 採用' : '採用'} tone={on ? 'teal' : 'gray'} onPress={() => set(u.id, { decision: 'accepted' })} />
                  <Chip label={!on ? '✓ 不採用' : '不採用'} tone={!on ? 'red' : 'gray'} onPress={() => set(u.id, { decision: 'rejected' })} />
                  <Chip
                    label="修改"
                    tone="gray"
                    icon="edit"
                    onPress={() => {
                      setEdit(u);
                      setForm(formOf(u));
                    }}
                  />
                </>
              ) : (
                <Chip label={on ? '已採用' : '未採用'} tone={on ? 'teal' : 'gray'} />
              )}
              {onSource && u.sourceSegmentIds.length ? <Chip label="原文" tone="gray" icon="folder" onPress={() => onSource(u.sourceSegmentIds, `原文:${FIELD_LABEL[u.field]}`)} /> : null}
            </Row>
          </View>
        );
      })}
      <Sheet
        visible={!!edit}
        onClose={() => setEdit(null)}
        title={edit ? `修改:${FIELD_LABEL[edit.field]}` : ''}
        footer={
          <Button
            title="修改後採用"
            disabled={!patch}
            onPress={() => {
              if (edit && patch) set(edit.id, { ...patch, decision: 'accepted' });
              setEdit(null);
            }}
          />
        }
      >
        {edit?.field === 'machine' ? (
          <>
            {input('brand', '品牌')}
            <Row gap={SP.md}>
              <View style={{ flex: 1 }}>{input('tonnage', '噸數', { keyboardType: 'numeric' })}</View>
              <View style={{ flex: 1 }}>{input('qty', '台數', { keyboardType: 'numeric' })}</View>
            </Row>
          </>
        ) : edit?.field === 'contact' ? (
          <>
            {input('name', '姓名')}
            <Row gap={SP.md}>
              <View style={{ flex: 1 }}>{input('title', '職稱')}</View>
              <View style={{ flex: 1 }}>{input('department', '部門')}</View>
            </Row>
            {input('phone', '電話', { keyboardType: 'phone-pad' })}
            {input('email', 'Email', { keyboardType: 'email-address', autoCapitalize: 'none' })}
          </>
        ) : (
          input('value', '內容')
        )}
        {quotes.length ? (
          <>
            <Txt size={T.small} weight="600" color={C.text2} style={{ marginBottom: 6 }}>
              來源
            </Txt>
            {quotes.map((q) => (
              <View key={q.id} style={styles.quote}>
                <Txt size={T.small} color={C.text2}>
                  {q.speaker ? `${q.speaker}:` : ''}「{q.text}」
                </Txt>
              </View>
            ))}
            {onSource && edit ? <Button title="開啟原文(可播放錄音)" variant="ghost" small icon="folder" onPress={() => onSource(edit.sourceSegmentIds, `原文:${FIELD_LABEL[edit.field]}`)} /> : null}
          </>
        ) : null}
      </Sheet>
    </Card>
  );
}

const styles = StyleSheet.create({
  no: { width: 28, height: 28, borderRadius: 14, borderWidth: 1, borderColor: C.tealLine, alignItems: 'center', justifyContent: 'center' },
  item: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.lineSoft, paddingVertical: SP.sm, marginTop: SP.xs },
  quote: { borderLeftWidth: 2, borderLeftColor: C.tealLine, paddingLeft: SP.sm, marginBottom: SP.xs },
  upd: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.lineSoft, paddingVertical: SP.sm, borderRadius: R.sm },
});

/** 這次拜訪整理出的「偏好與避免事項」(唯讀):避免排前面,紅色標示;略過的不顯示 */
export function PrefsList({ v }: { v: Visit }) {
  const list = (v.ai?.prefs || []).filter((p) => p.decision !== 'skipped' && p.content.trim());
  if (!list.length) return <Txt size={T.small} color={C.text3}>這次拜訪沒有整理出偏好或避免事項。</Txt>;
  const sorted = [...list].sort((a, b) => (a.type === b.type ? 0 : a.type === 'avoid' ? -1 : 1));
  return (
    <View style={{ gap: SP.sm }}>
      {sorted.map((p, i) => (
        <Row key={i} style={{ alignItems: 'flex-start', gap: SP.sm }}>
          <Chip label={p.type === 'avoid' ? '避免' : '偏好'} tone={p.type === 'avoid' ? 'red' : 'teal'} />
          <View style={{ flex: 1 }}>
            <Txt>{p.content}</Txt>
            {p.target === 'contact' && p.targetName ? (
              <Txt size={T.tiny + 1} color={C.text3}>
                對象:{p.targetName}
              </Txt>
            ) : null}
          </View>
        </Row>
      ))}
    </View>
  );
}
