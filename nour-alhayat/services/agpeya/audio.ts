import * as FileSystem from 'expo-file-system/legacy';
import { AgpeyaHourId } from '@/types/agpeya';
import { getAgpeyaAudioUrl } from './audioSources';

const AGPEYA_AUDIO_DIR = `${FileSystem.documentDirectory ?? ''}agpeya-audio/`;

async function ensureDir(): Promise<void> {
  if (!FileSystem.documentDirectory) throw new Error('مساحة تخزين التطبيق غير متاحة');
  const info = await FileSystem.getInfoAsync(AGPEYA_AUDIO_DIR);
  if (!info.exists) await FileSystem.makeDirectoryAsync(AGPEYA_AUDIO_DIR, { intermediates: true });
}

export async function getLocalAgpeyaAudioPath(hourId: AgpeyaHourId): Promise<string> {
  return `${AGPEYA_AUDIO_DIR}${hourId}.mp3`;
}

export async function isAgpeyaAudioCached(hourId: AgpeyaHourId): Promise<boolean> {
  const info = await FileSystem.getInfoAsync(await getLocalAgpeyaAudioPath(hourId));
  return info.exists && (info.size ?? 0) > 1024;
}

export async function downloadAgpeyaAudio(hourId: AgpeyaHourId, onProgress?: (progress: number) => void): Promise<string> {
  await ensureDir();
  const localUri = await getLocalAgpeyaAudioPath(hourId);
  const download = FileSystem.createDownloadResumable(getAgpeyaAudioUrl(hourId), localUri, {}, (progress) => {
    if (progress.totalBytesExpectedToWrite > 0) onProgress?.(progress.totalBytesWritten / progress.totalBytesExpectedToWrite);
  });
  const result = await download.downloadAsync();
  if (!result || result.status !== 200) {
    await FileSystem.deleteAsync(localUri, { idempotent: true });
    throw new Error('فشل تحميل الصوت. تحقق من المصدر أو الاتصال.');
  }
  return localUri;
}

export async function deleteAgpeyaAudio(hourId: AgpeyaHourId): Promise<void> {
  await FileSystem.deleteAsync(await getLocalAgpeyaAudioPath(hourId), { idempotent: true });
}
