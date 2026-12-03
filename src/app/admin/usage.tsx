import React, { useState } from 'react';
import { View } from 'react-native';
import { AdminTable, PageTitle, Panel, StatCard, useWide } from '../../components/admin';
import { Button, Chip, Field, Row, Segmented, Toggle, Txt } from '../../components/ui';
import { Sheet } from '../../components/Sheet';
import { alertDialog } from '../../components/Dialog';
import { C, SP, T } from '../../theme';
import { useAppState } from '../../store/store';
import { coverage, perQuestion, perSales, perSalesKind } from '../../store/metrics';
import { customerById, purposeOf, visitKindOf } from '../../store/selectors';
import { router } from 'expo-router';
import { upsertUser } from '../../store/actions';
import { addDays, fmtDate, fmtHours, parseYmd, pct, ymd } from '../../lib/util';
import type { Role, User, Visit } from '../../types';

// B5 使用狀況與帳號(T-B5-04~T-B5-16):回答覆蓋率與流程已處理率分開;每位業務的拜訪數、確認率、平均確認時間
export default function AdminUsage() {
  const s = useAppState();
  const wide = useWide();
  // 統計區間:日/週/月(可往前後翻),或近 30 天
  const [mode, setMode] = useState<'day' | 'week' | 'month' | '30'>('month');
  const [anchor, setAnchor] = useState(ymd());
  const [edit, setEdit] = useState<User | 'new' | null>(null);
  const [f, setF] = useState({ name: '', account: '', team: '', role: 'sales' as Role, password: '1234' });

  const range = periodOf(mode, anchor);
  const vs = s.visits.filter((v) => v.status !== 'draft' && ymd(new Date(v.visitAt)) >= range.from && ymd(new Date(v.visitAt)) <= range.to);
  const kindTotal = kinds0(vs);
  const shift = (n: number) => {
    const d = parseYmd(anchor);
    if (mode === 'day') setAnchor(ymd(addDays(d, n)));
    else if (mode === 'week') setAnchor(ymd(addDays(d, 7 * n)));
    else if (mode === 'month') setAnchor(ymd(new Date(d.getFullYear(), d.getMonth() + n, 1)));
  };
  const cov = coverage(vs);
  const rows = perSales(s, vs);
  const qrows = perQuestion(s, vs);
  const kinds = perSalesKind(s, vs);
  const [kindUser, setKindUser] = useState<string | null>(null);
  const kindRow = kinds.find((k) => k.user.id === kindUser);
  const total = rows.reduce((a, r) => a + r.count, 0);
  const totalConfirmed = rows.reduce((a, r) => a + r.confirmed, 0);
  const sales = s.users.filter((u) => u.role === 'sales');
  const admins = s.users.filter((u) => u.role === 'admin');
  const activeCount = s.users.filter((u) => u.active).length;

  const openUser = (u: User | 'new') => {
    setEdit(u);
    setF(u === 'new' ? { name: '', account: '', team: '', role: 'sales', password: '1234' } : { name: u.name, account: u.account, team: u.team, role: u.role, password: u.password });
  };

  const saveUser = () => {
    if (edit === 'new' && activeCount >= s.settings.trialAccountCap) {
      alertDialog('已達試用帳號上限', `目前上限為 ${s.settings.trialAccountCap} 人,可在系統設定調整。`);
      return;
    }
    if (s.users.some((u) => u.account === f.account.trim() && (edit === 'new' || u.id !== edit?.id))) {
      alertDialog('帳號重複', '這個帳號已被使用。');
      return;
    }
    upsertUser({ ...(edit && edit !== 'new' ? edit : {}), name: f.name, account: f.account, team: f.team, role: f.role, password: f.password });
    setEdit(null);
  };

  return (
    <View>
      <PageTitle
        title="使用狀況與帳號"
        right={
          <Segmented
            value={mode}
            onChange={(m) => {
              setMode(m);
              setAnchor(ymd());
            }}
            options={[
              { value: 'day', label: '日' },
              { value: 'week', label: '週' },
              { value: 'month', label: '月' },
              { value: '30', label: '近 30 天' },
            ]}
            style={{ width: 320 }}
          />
        }
      />
      <Row style={{ marginBottom: SP.md }} gap={SP.sm}>
        {mode !== '30' ? <Button title="‹" small full={false} variant="secondary" onPress={() => shift(-1)} /> : null}
        <Txt weight="800" style={{ minWidth: 150, textAlign: 'center' }}>
          {range.label}
        </Txt>
        {mode !== '30' ? <Button title="›" small full={false} variant="secondary" onPress={() => shift(1)} /> : null}
        {mode !== '30' && !(range.from <= ymd() && ymd() <= range.to) ? <Button title="回到今天" small full={false} variant="ghost" onPress={() => setAnchor(ymd())} /> : null}
      </Row>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: SP.md, marginBottom: SP.lg }}>
        <StatCard label="有效拜訪" value={`${kindTotal.effective} 筆`} sub={`已入庫 ${kindTotal.total} 筆・有效比例 ${pct(kindTotal.effective, kindTotal.total)}`} />
        <StatCard label="一般拜訪" value={`${kindTotal.general} 筆`} sub="必答題都沒有回答到" tone={kindTotal.general ? 'yellow' : undefined} />
        <StatCard label="回答覆蓋率" value={pct(cov.answered, cov.total)} sub="必答題客戶有回覆" />
        <StatCard label="流程已處理率" value={pct(cov.handled, cov.total)} sub="含「未提供/不適用」" tone="orange" />
      </View>

      <Panel title="拜訪成效:有效拜訪與一般拜訪">
        <AdminTable
          rows={kinds}
          keyOf={(r) => r.user.id}
          onRowPress={(r) => setKindUser(r.user.id)}
          minWidth={560}
          cols={[
            { key: 'u', title: '業務', render: (r) => r.user.name },
            { key: 't', title: '已入庫拜訪', width: 96, render: (r) => `${r.total} 筆` },
            { key: 'e', title: '有效拜訪', width: 90, render: (r) => <Txt size={T.small} weight="700" color={C.teal}>{r.effective} 筆</Txt> },
            { key: 'g', title: '一般拜訪', width: 90, render: (r) => <Txt size={T.small} weight="700" color={r.general ? C.yellow : C.text3}>{r.general} 筆</Txt> },
            { key: 'p', title: '有效比例', width: 84, render: (r) => pct(r.effective, r.total) },
            { key: 'r', title: '一般拜訪原因', render: (r) => Array.from(r.reasons.entries()).map(([k, n]) => `${k} ${n}`).join('、') || '—' },
          ]}
        />
      </Panel>

      <Sheet visible={!!kindRow} onClose={() => setKindUser(null)} title={kindRow ? `${kindRow.user.name}:拜訪明細(${range.label})` : ''}>
        {kindRow?.visits.length ? (
          kindRow.visits.map((v) => {
            const k = visitKindOf(v);
            return (
              <Row key={v.id} style={{ paddingVertical: SP.sm, borderBottomWidth: 1, borderBottomColor: C.lineSoft, alignItems: 'flex-start' }} gap={SP.sm}>
                <Chip label={k === 'effective' ? '有效' : '一般'} tone={k === 'effective' ? 'teal' : 'yellow'} />
                <View style={{ flex: 1 }}>
                  <Txt size={T.small} weight="600">
                    {fmtDate(v.visitAt)} {customerById(s, v.customerId)?.name || '未指定客戶'}
                  </Txt>
                  <Txt size={T.small} color={C.text2}>
                    {k === 'general' ? (v.ai?.generalNotes || []).join('、') || '其他接洽情況' : purposeOf(v, s) || v.ai?.summary.keyPoints.text}
                  </Txt>
                </View>
                <Button
                  title="報告"
                  small
                  full={false}
                  variant="ghost"
                  onPress={() => {
                    setKindUser(null);
                    router.push(`/admin/review/${v.id}`);
                  }}
                />
              </Row>
            );
          })
        ) : (
          <Txt color={C.text3}>這段期間沒有已入庫的拜訪</Txt>
        )}
      </Sheet>

      <View style={{ flexDirection: wide ? 'row' : 'column', gap: SP.lg, alignItems: 'flex-start' }}>
        <Panel title="分業務" style={wide ? { flex: 1 } : { alignSelf: 'stretch' }}>
          <AdminTable
            rows={[...rows, { user: { id: '_sum', name: `合計(${rows.length} 位業務)` } as User, count: total, confirmed: totalConfirmed, avgMs: 0, edits: 0 }]}
            keyOf={(r) => r.user.id}
            minWidth={520}
            cols={[
              { key: 'n', title: '業務', render: (r) => r.user.name },
              { key: 'c', title: '拜訪數', width: 80, render: (r) => `${r.count}` },
              { key: 'r', title: '確認率', width: 90, render: (r) => pct(r.confirmed, r.count) },
              { key: 'a', title: '平均確認時間', width: 120, render: (r) => (r.user.id === '_sum' ? '—' : r.confirmed ? fmtHours(r.avgMs) : '—') },
            ]}
          />
        </Panel>
        <Panel title="分題目" style={wide ? { flex: 1 } : { alignSelf: 'stretch' }}>
          <AdminTable
            rows={qrows}
            keyOf={(r) => r.q.id}
            minWidth={520}
            empty="期間內沒有已入庫的拜訪"
            cols={[
              { key: 'q', title: '題目', render: (r) => `${r.q.code} ${r.q.text}` },
              { key: 'n', title: '出現', width: 60, render: (r) => `${r.asked}` },
              { key: 'a', title: '回答覆蓋', width: 90, render: (r) => pct(r.answered, r.asked) },
              { key: 'h', title: '已處理', width: 80, render: (r) => pct(r.handled, r.asked) },
            ]}
          />
        </Panel>
      </View>

      <Panel title="帳號" right={<Button title="新增帳號" small full={false} onPress={() => openUser('new')} />}>
        <Txt size={T.small} color={C.text} style={{ marginBottom: SP.md }}>
          業務 {sales.length} 人+管理者 {admins.length} 人=共 {s.users.length} 人(試用上限 {s.settings.trialAccountCap} 人)
        </Txt>
        <AdminTable
          rows={s.users}
          keyOf={(r) => r.id}
          onRowPress={openUser}
          minWidth={560}
          cols={[
            { key: 'n', title: '姓名', render: (r) => r.name },
            { key: 'a', title: '帳號', width: 100, render: (r) => r.account },
            { key: 't', title: '組別', width: 110, render: (r) => r.team || '—' },
            { key: 'r', title: '角色', width: 90, badge: true, render: (r) => <Chip label={r.role === 'admin' ? '管理者' : '業務'} tone={r.role === 'admin' ? 'orange' : 'teal'} /> },
            { key: 's', title: '啟用', width: 80, render: (r) => <Toggle value={r.active} onChange={(v) => upsertUser({ ...r, active: v })} disabled={r.id === s.sessionUserId} /> },
            { key: 'd', title: '建立日', width: 110, render: (r) => fmtDate(r.createdAt) },
          ]}
        />
      </Panel>

      <Sheet visible={!!edit} onClose={() => setEdit(null)} title={edit === 'new' ? '新增帳號' : '編輯帳號'} footer={<Button title="儲存" disabled={!f.name.trim() || !f.account.trim() || f.password.length < 4} onPress={saveUser} />}>
        <Field label="姓名" value={f.name} onChangeText={(t) => setF({ ...f, name: t })} />
        <Field label="帳號" value={f.account} onChangeText={(t) => setF({ ...f, account: t })} autoCapitalize="none" />
        <Field label="組別" value={f.team} onChangeText={(t) => setF({ ...f, team: t })} placeholder="例:業務一組" />
        <Field label="密碼" value={f.password} onChangeText={(t) => setF({ ...f, password: t })} />
        <Txt size={T.small} color={C.text2} weight="600" style={{ marginBottom: 6 }}>
          角色
        </Txt>
        <Segmented
          value={f.role}
          onChange={(v) => setF({ ...f, role: v })}
          options={[
            { value: 'sales', label: '業務' },
            { value: 'admin', label: '管理者' },
          ]}
        />
      </Sheet>
    </View>
  );
}

/** 統計區間 */
function periodOf(mode: 'day' | 'week' | 'month' | '30', anchor: string): { from: string; to: string; label: string } {
  const d = parseYmd(anchor);
  const md = (x: Date) => `${x.getMonth() + 1}/${x.getDate()}`;
  if (mode === 'day') return { from: anchor, to: anchor, label: `${d.getFullYear()}/${md(d)}` };
  if (mode === 'week') {
    const mon = addDays(d, -((d.getDay() + 6) % 7));
    const sun = addDays(mon, 6);
    return { from: ymd(mon), to: ymd(sun), label: `${md(mon)}–${md(sun)}` };
  }
  if (mode === 'month') {
    const a = new Date(d.getFullYear(), d.getMonth(), 1);
    const b = new Date(d.getFullYear(), d.getMonth() + 1, 0);
    return { from: ymd(a), to: ymd(b), label: `${d.getFullYear()} 年 ${d.getMonth() + 1} 月` };
  }
  const t = new Date();
  return { from: ymd(addDays(t, -29)), to: ymd(t), label: `近 30 天(${md(addDays(t, -29))}–${md(t)})` };
}

/** 全組有效/一般拜訪筆數(只計已入庫) */
function kinds0(vs: Visit[]) {
  const done = vs.filter((v) => v.status === 'confirmed');
  const effective = done.filter((v) => visitKindOf(v) === 'effective').length;
  return { total: done.length, effective, general: done.length - effective };
}
