import React from "react";
import { Image, StyleSheet, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Header, Screen } from "../../components/Screen";
import { Button, Row, Txt } from "../../components/ui";
import { GlassFrame } from "../../components/GlassFrame";
import { DarkChip } from "../../components/ListUI";
import { FLOW, LIST, RUI } from "../../assets";
import { C, SP, T } from "../../theme";
import { useAppState } from "../../store/store";
import { customerById, visitById } from "../../store/selectors";
import { discardDraft, patchVisit, recordConsent } from "../../store/actions";
import { useLeaveGuard } from "../../lib/nav";

// S04 錄音同意(T-S04-03、T-S04-05、T-S04-06):開始錄音前的必經關卡,紀錄時間、操作人與文字版本
export default function Consent() {
  const { visitId } = useLocalSearchParams<{ visitId: string }>();
  const s = useAppState();
  const v = visitById(s, visitId);
  const c = customerById(s, v?.customerId);
  // 任何方式返回都清掉這筆尚未開始的紀錄
  const allowLeave = useLeaveGuard({ dirty: false, confirm: async () => true, onLeave: () => discardDraft(visitId) });
  if (!v) return null;

  return (
    <Screen
      bg="record"
      header={
        <Header title="錄音" />
      }
      footer={
        <>
          <Button
            title="已取得客戶同意"
            img={FLOW.icCheckCircle}
            onPress={() => {
              recordConsent(v.id);
              allowLeave();
              router.replace({
                pathname: "/record/recording",
                params: { visitId: v.id },
              });
            }}
          />
          <Button
            title="客戶不同意,改用口述"
            variant="secondary"
            img={RUI.mic}
            onPress={() => {
              patchVisit(v.id, { source: "dictation" });
              allowLeave();
              router.replace({
                pathname: "/record/dictate",
                params: { visitId: v.id },
              });
            }}
          />
        </>
      }
    >
      {/* 麥克風主視覺 */}
      <View style={{ alignItems: "center", marginTop: SP.sm, marginBottom: SP.md }}>
        <Image source={FLOW.recHero} style={{ width: 260, height: 260 * FLOW.heroRatio }} resizeMode="contain" />
      </View>
      <GlassFrame kind="big" padding={16} overlay={<Image source={LIST.glowBR} style={styles.glow} resizeMode="stretch" />}>
        <Row style={{ marginBottom: SP.md }}>
          <Image source={FLOW.recConsent} style={{ width: 52, height: 52 }} />
          <View style={styles.vsep} />
          <Txt size={T.h2} weight="800" style={{ flex: 1, letterSpacing: 1 }}>
            錄音同意聲明
          </Txt>
          <DarkChip label={`版本 ${s.settings.consentVersion}`} />
        </Row>
        <Txt style={{ lineHeight: 26 }}>{s.settings.consentText}</Txt>
        {c ? (
          <Txt size={T.small} color={C.text2} style={{ marginTop: SP.md }}>
            客戶:{c.name}
          </Txt>
        ) : null}
      </GlassFrame>
    </Screen>
  );
}

const styles = StyleSheet.create({
  glow: { position: "absolute", right: -4, bottom: -7, width: 200, height: 200 * (247 / 600), opacity: 0.9 },
  vsep: { width: 1, height: 44, backgroundColor: "rgba(0,229,255,0.35)", marginHorizontal: SP.md },
});
