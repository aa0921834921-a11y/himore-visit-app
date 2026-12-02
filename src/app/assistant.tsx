import React, { useEffect } from 'react';
import { Image, Pressable, View } from 'react-native';
import { Redirect, router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Header, Screen } from '../components/Screen';
import { Txt } from '../components/ui';
import { ChatView } from '../components/assistant/ChatView';
import { markAssistantSeen } from '../components/assistant/AssistantFab';
import { AI } from '../assets';
import { useAppState } from '../store/store';
import { currentUser } from '../store/selectors';
import { resetChat, useAssistantChat } from '../services/assistant/store';

// AI 助理(GPT 設計稿 A):問拜訪紀錄、整理週報、用內容找客戶、匯出內容與檔案、一句話更正
export default function AssistantScreen() {
  const s = useAppState();
  const me = currentUser(s);
  const chat = useAssistantChat();
  const insets = useSafeAreaInsets();
  useEffect(() => markAssistantSeen(), []);
  if (!me) return <Redirect href="/login" />;
  return (
    <Screen
      scroll={false}
      padded={false}
      bottomInset={false}
      header={
        <Header
          title="AI 助理"
          right={
            <Pressable onPress={resetChat} disabled={chat.busy || !chat.msgs.length} accessibilityRole="button" accessibilityLabel="新對話" style={({ pressed }) => ({ opacity: chat.busy || !chat.msgs.length ? 0.45 : pressed ? 0.7 : 1 })}>
              <View style={{ width: 60, height: 60, alignItems: 'center', justifyContent: 'flex-end' }}>
                <Image source={AI.newChat} style={{ position: 'absolute', left: 0, top: 0, width: 60, height: 60 }} />
                <Txt size={10} weight="800" color="#DDF6F8" style={{ marginBottom: 13 }}>
                  新對話
                </Txt>
              </View>
            </Pressable>
          }
        />
      }
    >
      <ChatView
        isAdmin={me.role === 'admin'}
        bottomPad={insets.bottom}
        onOpenVisit={(id) => router.push(`/visit/${id}`)}
        onOpenCustomer={(id) => router.push(`/customer/${id}`)}
      />
    </Screen>
  );
}
