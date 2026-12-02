import React, { useEffect } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams, useIsFocused } from 'expo-router';
import { Header, Screen } from '../../../components/Screen';
import { Button, Icon, Notice, Txt } from '../../../components/ui';
import { FLOW, HOME_UI, ME, RUI } from '../../../assets';
import { GlassFrame } from '../../../components/GlassFrame';
import { DarkChip } from '../../../components/ListUI';
import type { AiTask } from '../../../types';
import { Loader } from '../../../components/Loader';
import { goBack } from '../../../lib/nav';
import { C, SP, T } from '../../../theme';
import { showToast, useAppState, useOnline } from '../../../store/store';
import { discardDraft } from '../../../store/actions';
import { confirmDialog } from '../../../components/Dialog';
import { customerById, visitById } from '../../../store/selectors';
import { retryVisit, runPipeline } from '../../../services/processing';
import { taskInfo, visitTasks } from '../../../services/ai/models';
import { ai } from '../../../services/ai';

// S08 處理中(T-S08-01~T-S08-14):四階段依實際狀態更新;可離開,完成後提示
const STAGES = [
  { n: 1, done: '上傳完成', active: '上傳中', wait: '上傳(等待中)' },
  { n: 2, done: '轉文字完成', active: '轉文字中', wait: '轉文字(等待中)' },
  { n: 3, done: '整理重點完成', active: '整理重點中', wait: '整理重點(等待中)' },
  { n: 4, done: '題庫比對完成', active: '題庫比對中', wait: '題庫比對(等待中)' },
];

/** 各模型工作的圖示(GPT 設計稿) */
const TASK_IMG: Partial<Record<AiTask, number>> = { asr: RUI.mic, diar: FLOW.icGroup, vision: FLOW.supCamera, doc: ME.folder, llm: RUI.text };

export default function Processing() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useAppState();
  const online = useOnline();
  const focused = useIsFocused();
  const v = visitById(s, id);

  useEffect(() => {
    if (v?.status === 'processing') runPipeline(v.id);
  }, [v?.id, v?.status]);

  useEffect(() => {
    if (focused && v?.status === 'pending_confirm') router.replace(`/visit/${v.id}/confirm`);
  }, [focused, v?.status, v?.id]);

  if (!v) return null;
  const c = customerById(s, v.customerId);
  const failed = v.status === 'failed';
  const waitingNet = v.stage === 1 && v.upload === 'pending';

  return (
    <Screen bg="process" header={<Header title="處理中" />}>
      <View style={{ alignItems: 'center', marginTop: SP.lg, marginBottom: SP.lg }}>
        {failed ? (
          <View style={styles.halo}>
            <Icon name="warn" size={56} color={C.red} />
          </View>
        ) : (
          <Loader size={130}>
            <Image source={FLOW.icChipCircuit} style={{ width: 50, height: 50 }} />
          </Loader>
        )}
        <Txt size={T.h1} weight="800" style={{ marginTop: SP.lg, letterSpacing: 2 }}>
          {failed ? '處理失敗' : '拜訪紀錄處理中'}
        </Txt>
        {/* 目前在工作的模型,放在標題下方最顯眼的位置 */}
        {!failed && v.aiTask ? (
          <Txt size={T.h3} weight="800" color={C.teal} center style={{ marginTop: SP.xs }}>
            正在用 {taskInfo(v.aiTask).model} {taskInfo(v.aiTask).label}
          </Txt>
        ) : null}
        <Txt color={C.text2} center style={{ marginTop: SP.xs }}>
          {failed ? '內容已保存在手機中,可以重試' : '可離開此頁,完成後會通知您'}
        </Txt>
        {c ? (
          <Txt size={T.small} color={C.text3} style={{ marginTop: SP.xs }}>
            {c.name}・{v.code}
          </Txt>
        ) : null}
      </View>

      <GlassFrame kind="big" padding={10}>
        {STAGES.map((st, i) => {
          const isDone = v.stage > st.n || v.status === 'pending_confirm';
          const isActive = !isDone && v.stage === st.n && !failed;
          const isFailed = failed && v.stage === st.n;
          const label = isDone ? st.done : isFailed ? `${st.active.replace('中', '')}失敗` : isActive ? (st.n === 1 && waitingNet ? '等待網路連線' : st.active) : st.wait;
          const row = (
            <View style={styles.stage}>
              {isActive ? <Loader size={30} /> : <Image source={isDone ? HOME_UI.cbOn : HOME_UI.cbOff} style={{ width: 30, height: 30, opacity: isFailed ? 0.5 : 1, borderRadius: 15 }} />}
              <View style={{ flex: 1, marginLeft: SP.md }}>
                <Txt size={T.h3} weight={isActive || isDone ? '800' : '600'} color={isFailed ? '#FF6B66' : isDone || isActive ? C.text : C.text3}>
                  {label}
                </Txt>
                {isActive && v.stageNote ? (
                  <Txt size={T.small} weight="700" color={C.teal} numberOfLines={1}>
                    {v.stageNote}
                  </Txt>
                ) : null}
              </View>
            </View>
          );
          // 進行中的階段用亮框框起來
          return isActive ? (
            <GlassFrame key={st.n} kind="row" padding={2} style={{ marginVertical: 4 }}>
              {row}
            </GlassFrame>
          ) : (
            <View key={st.n} style={[{ paddingHorizontal: 8 }, i > 0 && !(v.stage === st.n - 1 && !failed) && styles.stageBorder]}>
              {row}
            </View>
          );
        })}
      </GlassFrame>

      {/* AI 模型分工:這筆拜訪用到哪些模型、現在是哪一個在工作 */}
      {!failed ? (
        <GlassFrame kind="big" padding={14} style={{ marginTop: SP.lg }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: SP.md }}>
            <Image source={ME.ai} style={{ width: 40, height: 40 }} />
            <View style={{ marginLeft: SP.md, flex: 1 }}>
              <Txt size={T.h3} weight="800">
                AI 模型分工
              </Txt>
              <Txt size={T.small} color={C.text2}>
                {ai.isMock ? '示範模式:模擬各模型的工作流程' : '在自建 AI 伺服器上執行,錄音與照片不經過雲端 AI 服務'}
              </Txt>
            </View>
          </View>
          {visitTasks(v).map((t, i) => {
            const info = taskInfo(t);
            const done = (v.aiDone || []).includes(t) || v.stage > 4;
            const active = !done && v.aiTask === t;
            const img = TASK_IMG[t];
            return (
              <GlassFrame key={t} kind={active ? 'rowOn' : 'row'} padding={0} style={{ marginBottom: SP.sm }}>
              <View style={styles.model}>
                <View style={styles.modelIcon}>
                  <Image source={ME.tile} style={{ position: 'absolute', left: 0, top: 0, width: 42, height: 42 }} />
                  {img ? <Image source={img} style={{ width: 22, height: 22, opacity: active || done ? 1 : 0.6 }} /> : <Icon name={info.icon} size={20} color={active ? C.teal : C.text2} />}
                </View>
                <View style={{ flex: 1, marginLeft: SP.md }}>
                  <Txt weight="800" color={active || done ? C.text : C.text3} numberOfLines={1}>
                    {active ? `正在用 ${info.model} ${info.label}` : `${info.label}・${info.model}`}
                  </Txt>
                  <Txt size={T.small} color={active ? C.teal : C.text2} numberOfLines={1}>
                    {info.maker}
                  </Txt>
                </View>
                {active ? <Loader size={24} /> : done ? <Image source={HOME_UI.cbOn} style={{ width: 26, height: 26 }} /> : <DarkChip label="等待" />}
              </View>
              </GlassFrame>
            );
          })}
        </GlassFrame>
      ) : null}

      {waitingNet ? <Notice tone="yellow" icon="offline" text={online ? '準備上傳…' : '目前離線。紀錄已存在手機,恢復連線後會自動上傳並繼續處理。'} /> : null}
      {failed ? (
        <>
          <Notice tone="red" text={`處理失敗,內容已保存在手機中。${v.error ? `\n原因:${v.error}` : ''}`} />
          <Button title="重試" onPress={() => retryVisit(v.id)} />
          <Button title="回到補充資料(加文字或檔案後重新整理)" variant="secondary" style={{ marginTop: SP.sm }} onPress={() => router.push(`/visit/${v.id}/supplement`)} />
          <Button
            title="刪除這筆紀錄"
            variant="danger"
            style={{ marginTop: SP.sm }}
            onPress={async () => {
              const ok = await confirmDialog({
                title: '刪除這筆拜訪紀錄?',
                message: `${c?.name || '未指定客戶'}・${v.code}\n錄音、文字與補充資料都會刪除,無法復原。行程會保留,可以重新開始記錄。`,
                ok: '刪除',
                danger: true,
              });
              if (!ok) return;
              discardDraft(v.id);
              showToast('已刪除這筆紀錄', 'success');
              router.replace('/home');
            }}
          />
        </>
      ) : null}
      <View style={{ height: SP.lg }} />
      <Button title="離開此頁,背景處理" img={FLOW.icExternal} onPress={() => goBack()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  halo: { width: 120, height: 120, borderRadius: 60, borderWidth: 1, borderColor: C.tealLine, backgroundColor: 'rgba(0,214,198,0.08)', alignItems: 'center', justifyContent: 'center' },
  stage: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 6 },
  model: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, paddingHorizontal: 10 },
  modelIcon: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
  stageBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(0,229,255,0.22)' },
});
