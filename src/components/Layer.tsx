import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Animated, Modal, Platform, StyleSheet } from 'react-native';

/**
 * 浮層(取代 Modal)
 * - App:就是原本的 Modal
 * - 網頁:直接掛在 <body> 的一層固定定位 div,不用 react-native-web 的 Modal。
 *   RNW 的 Modal 有「焦點陷阱」,只要焦點跑到浮層外面(iPhone 從選檔器回來、鍵盤收起)
 *   就會對浮層裡每個元素逐一呼叫 focus(),iPhone Safari/Chrome 會因此卡死或整頁重新載入。
 */
export function Layer({
  visible,
  onRequestClose,
  animation = 'slide',
  children,
}: {
  visible: boolean;
  onRequestClose: () => void;
  animation?: 'slide' | 'fade';
  children: React.ReactNode;
}) {
  if (Platform.OS !== 'web') {
    return (
      <Modal visible={visible} transparent animationType={animation} onRequestClose={onRequestClose}>
        {children}
      </Modal>
    );
  }
  if (!visible || typeof document === 'undefined') return null;
  return <WebLayer onRequestClose={onRequestClose} animation={animation}>{children}</WebLayer>;
}

function WebLayer({
  onRequestClose,
  animation,
  children,
}: {
  onRequestClose: () => void;
  animation: 'slide' | 'fade';
  children: React.ReactNode;
}) {
  const [a] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(a, { toValue: 1, duration: 200, useNativeDriver: false }).start();
  }, [a]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onRequestClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onRequestClose]);
  const anim =
    animation === 'slide'
      ? { transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [60, 0] }) }], opacity: a }
      : { opacity: a };
  return createPortal(
    <Animated.View style={[styles.fixed, anim]}>{children}</Animated.View>,
    document.body,
  );
}

const styles = StyleSheet.create({
  // 網頁才有 fixed
  fixed: { position: 'fixed' as 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 9000 },
});
