import React from 'react';
import { Image, Linking, Platform, Pressable, StyleSheet, View } from 'react-native';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';
import { Icon, IconButton, Txt } from './ui';
import { C, R, SP, T } from '../theme';
import type { Attachment, Visit } from '../types';
import { exportZipUrl, isActive as syncActive, mediaUri } from '../services/sync';
import { showToast } from '../store/store';
import { fmtBytes } from '../services/files';
import { GlassFrame } from './GlassFrame';
import { DarkChip } from './ListUI';
import { FLOW } from '../assets';

/** 檔案類型圖示(GPT 素材):錄音、文字/文件、其他 */
function fileIcon(f: Attachment) {
  const n = f.name.toLowerCase();
  if (f.mimeType?.startsWith('audio/') || /\.(m4a|mp3|wav|aac|webm|ogg)$/.test(n)) return FLOW.supMic;
  if (f.mimeType?.startsWith('text/') || /\.(txt|docx?|pdf|xlsx?|csv|pptx?)$/.test(n)) return FLOW.supText;
  return FLOW.supUpload;
}

export async function openAttachment(a: Attachment) {
  try {
    // 網頁版,或檔案在伺服器上(在別的裝置看):用瀏覽器開啟/下載
    if (Platform.OS === 'web' || /^https?:/.test(a.uri)) {
      await Linking.openURL(a.uri);
      return;
    }
    if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(a.uri, { mimeType: a.mimeType, dialogTitle: a.name });
  } catch {
    // 檔案已不存在
  }
}

/** 照片縮圖+檔案清單 */
export function AttachmentList({ items: raw, onRemove, visit }: { items: Attachment[]; onRemove?: (id: string) => void; visit?: Visit }) {
  // 有中央資料伺服器時:這台裝置沒有原始檔就改從伺服器讀取
  const items = visit ? raw.map((a) => ({ ...a, uri: mediaUri(visit, a.uri) || a.uri })) : raw;
  const photos = items.filter((a) => a.kind === 'photo');
  const files = items.filter((a) => a.kind === 'file');
  if (!items.length) return null;
  return (
    <View>
      {photos.length ? (
        <View style={styles.grid}>
          {photos.map((p) => (
            <Pressable key={p.id} onPress={() => openAttachment(p)} style={styles.thumb}>
              <Image source={{ uri: p.uri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
              {onRemove ? (
                <Pressable onPress={() => onRemove(p.id)} style={styles.remove} hitSlop={6} accessibilityLabel="移除照片">
                  <Txt size={12} weight="700" color={C.white}>
                    ✕
                  </Txt>
                </Pressable>
              ) : null}
            </Pressable>
          ))}
        </View>
      ) : null}
      {files.map((f) => (
        <GlassFrame key={f.id} kind="row" padding={12} style={{ marginBottom: SP.sm }} onPress={() => openAttachment(f)}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Image source={fileIcon(f)} style={{ width: 40, height: 40 }} />
            <View style={styles.vsep} />
            <View style={{ flex: 1 }}>
              <Txt weight="700" numberOfLines={1}>
                {f.name}
              </Txt>
              {f.size ? <DarkChip label={fmtBytes(f.size)} style={{ alignSelf: 'flex-start', marginTop: 4 }} /> : null}
            </View>
            {onRemove ? <IconButton name="trash" size={18} color={C.text2} label="移除檔案" onPress={() => onRemove(f.id)} /> : null}
          </View>
        </GlassFrame>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: SP.sm, marginBottom: SP.sm },
  thumb: { width: 92, height: 92, borderRadius: R.md, overflow: 'hidden', backgroundColor: C.surface2, borderWidth: 1, borderColor: C.line },
  remove: { position: 'absolute', top: 4, right: 4, width: 22, height: 22, borderRadius: 11, backgroundColor: 'rgba(0,0,0,0.65)', alignItems: 'center', justifyContent: 'center' },
  vsep: { width: 1, height: 36, backgroundColor: 'rgba(0,229,255,0.35)', marginHorizontal: SP.md },
  file: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: R.md,
    paddingHorizontal: SP.md,
    paddingVertical: SP.sm,
    marginBottom: SP.sm,
    backgroundColor: 'rgba(9,33,43,0.9)',
  },
});

// ---------------------------------------------------------------- 原始檔下載(拜訪紀錄)

interface VisitFile {
  key: string;
  group: '錄音' | '照片' | '檔案';
  name: string;
  uri: string;
  mime: string;
  sub?: string;
}

const extOf = (uri: string, fallback: string) => {
  const m = uri.split('?')[0].match(/\.(\w{2,4})$/);
  return m ? `.${m[1].toLowerCase()}` : fallback;
};
const durText = (ms?: number) => {
  const s = Math.round((ms || 0) / 1000);
  return s ? `${Math.floor(s / 60)} 分 ${s % 60} 秒` : undefined;
};

/** 這筆拜訪上傳過的所有原始檔:錄音(含口述、補充口述)、照片、檔案 */
export function visitFiles(v: Visit): VisitFile[] {
  const r = v.raw;
  const out: VisitFile[] = [];
  const add = (f: Omit<VisitFile, 'uri'> & { uri?: string }) => {
    const uri = mediaUri(v, f.uri) || f.uri;
    if (uri) out.push({ ...f, uri });
  };
  const audioExt = Platform.OS === 'web' ? '.webm' : '.m4a';
  if (r.audioParts?.length)
    r.audioParts.forEach((p, i) =>
      add({ key: `a${i}`, group: '錄音', name: `${v.code}_錄音${r.audioParts!.length > 1 ? `_${i + 1}` : ''}${extOf(p.uri, audioExt)}`, uri: p.uri, mime: 'audio/mp4', sub: durText(p.durationMs) }),
    );
  else if (r.audioUri)
    add({ key: 'a0', group: '錄音', name: r.audioImported?.name || `${v.code}_錄音${extOf(r.audioUri, audioExt)}`, uri: r.audioUri, mime: 'audio/mp4', sub: durText(r.audioDurationMs) });
  (r.dictation || []).forEach(
    (d, i) => d.audioUri && add({ key: `d${i}`, group: '錄音', name: `${v.code}_口述_${i + 1}${extOf(d.audioUri, audioExt)}`, uri: d.audioUri, mime: 'audio/mp4', sub: '業務口述' }),
  );
  (r.supplements || []).forEach(
    (sp, i) => sp.audioUri && add({ key: `s${i}`, group: '錄音', name: `${v.code}_補充口述_${i + 1}${extOf(sp.audioUri, audioExt)}`, uri: sp.audioUri, mime: 'audio/mp4', sub: '補充口述' }),
  );
  (r.attachments || []).forEach((a) =>
    add({
      key: a.id,
      group: a.kind === 'photo' ? '照片' : '檔案',
      name: a.name,
      uri: a.uri,
      mime: a.mimeType || (a.kind === 'photo' ? 'image/jpeg' : 'application/octet-stream'),
      sub: a.size ? fmtBytes(a.size) : undefined,
    }),
  );
  return out;
}

/** 下載一個檔案:網頁直接下載;手機 App 用分享選單(可存到「檔案」或傳給別人) */
export async function downloadFile(f: { uri: string; name: string; mime: string }) {
  try {
    if (Platform.OS === 'web') {
      const el = document.createElement('a');
      el.href = f.uri;
      el.download = f.name;
      // 伺服器上的檔案(另一個網址)開新分頁下載,出錯時不會把 App 畫面蓋掉;本機檔案直接存成原檔名
      if (/^https?:/.test(f.uri)) {
        el.target = '_blank';
        el.rel = 'noopener';
      }
      document.body.appendChild(el);
      el.click();
      el.remove();
      return;
    }
    let local = f.uri;
    if (/^https?:/.test(f.uri)) {
      const dest = new File(Paths.cache, f.name.replace(/[\\/:*?"<>|]/g, '_'));
      if (dest.exists) dest.delete();
      local = (await File.downloadFileAsync(f.uri, dest)).uri;
    }
    if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(local, { mimeType: f.mime, dialogTitle: f.name });
  } catch (e) {
    showToast(`下載失敗:${e instanceof Error ? e.message : String(e)}(錄音保存期限過了,或這台裝置沒有原始檔)`, 'error');
  }
}

/** 拜訪紀錄的「原始檔案」區:依錄音、照片、檔案分類,每個檔案都能下載;有中央資料伺服器時可整筆打包 */
export function VisitFiles({ v }: { v: Visit }) {
  const files = visitFiles(v);
  const zip = syncActive() ? exportZipUrl({ visits: [v.id], name: `${v.code}_原始檔` }) : '';
  if (!files.length) return null;
  const groups = (['錄音', '照片', '檔案'] as const).map((g) => ({ g, list: files.filter((f) => f.group === g) })).filter((x) => x.list.length);
  return (
    <View style={{ marginBottom: SP.md }}>
      {groups.map(({ g, list }) => (
        <View key={g} style={{ marginBottom: SP.sm }}>
          <Txt size={T.small} weight="700" color={C.text2} style={{ marginBottom: 4 }}>
            {g}({list.length})
          </Txt>
          {list.map((f) => (
            <Pressable key={f.key} onPress={() => downloadFile(f)} style={styles.file} accessibilityRole="button" accessibilityLabel={`下載 ${f.name}`}>
              <Icon name={g === '錄音' ? 'mic' : g === '照片' ? 'photo' : 'attach'} size={20} color={C.teal} />
              <View style={{ flex: 1, marginLeft: SP.sm }}>
                <Txt size={T.small} weight="600" numberOfLines={1}>
                  {f.name}
                </Txt>
                {f.sub ? (
                  <Txt size={T.tiny + 1} color={C.text3}>
                    {f.sub}
                  </Txt>
                ) : null}
              </View>
              <Icon name="download" size={18} color={C.teal} />
              <Txt size={T.small} weight="700" color={C.teal} style={{ marginLeft: 4 }}>
                下載
              </Txt>
            </Pressable>
          ))}
        </View>
      ))}
      {zip && files.length > 1 ? (
        <Pressable onPress={() => downloadFile({ uri: zip, name: `${v.code}_原始檔.zip`, mime: 'application/zip' })} style={[styles.file, { justifyContent: 'center' }]} accessibilityRole="button">
          <Icon name="download" size={18} color={C.teal} />
          <Txt size={T.small} weight="800" color={C.teal} style={{ marginLeft: 6 }}>
            全部打包下載(ZIP,含報告摘要)
          </Txt>
        </Pressable>
      ) : null}
    </View>
  );
}
