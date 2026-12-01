import React, { useLayoutEffect, useRef } from 'react';
import { Image, ImageSourcePropType, Platform, StyleSheet, View } from 'react-native';
import { Asset } from 'expo-asset';

/**
 * 一整張外框圖當九宮格伸縮(四個角不變形)
 * - 網頁版:CSS border-image,由瀏覽器一次畫完,不會有拼接細線
 * - 手機 App:直接拉伸(後台主要在電腦上用,手機上差異很小)
 * slice:原圖四個角的像素大小;width:顯示時四個角的大小(pt)
 */
export function NineImage({ src, slice, width }: { src: ImageSourcePropType; slice: number; width: number }) {
  const ref = useRef<unknown>(null);
  useLayoutEffect(() => {
    if (Platform.OS !== 'web') return;
    const el = ref.current as HTMLElement | null;
    if (!el?.style) return;
    let uri = '';
    try {
      uri = Asset.fromModule(src as number).uri;
    } catch {
      uri = (src as { uri?: string })?.uri || '';
    }
    const st = el.style;
    st.boxSizing = 'border-box';
    st.borderStyle = 'solid';
    st.borderColor = 'transparent';
    st.borderWidth = `${width}px`;
    st.borderImageSource = `url("${uri}")`;
    st.borderImageSlice = `${slice} fill`;
    st.borderImageWidth = `${width}px`;
    st.borderImageRepeat = 'stretch';
  }, [src, slice, width]);
  if (Platform.OS !== 'web') return <Image source={src} style={StyleSheet.absoluteFill} resizeMode="stretch" pointerEvents="none" />;
  return <View ref={ref as never} style={StyleSheet.absoluteFill} pointerEvents="none" />;
}
