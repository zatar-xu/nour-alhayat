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
  if (process.env.EXPO_OS === 'web') return false;
  // Local audio caching is native-only; web playback uses the remote source.
  try {
    const info = await FileSystem.getInfoAsync(await getLocalAgpeyaAudioPath(hourId));
    return info.exists && (info.size ?? 0) > 1024;
  } catch {
    return false;
  }
}

export async function downloadAgpeyaAudio(hourId: AgpeyaHourId, onProgress?: (progress: number) => void): Promise<string> {
  if (process.env.EXPO_OS === 'web') { onProgress?.(1); return getAgpeyaAudioUrl(hourId); }
  await ensureDir();
  const localUri = await getLocalAgpeyaAudioPath(hourId);
  const partialUri = `${localUri}.part`;
  let lastError: unknown = null;
  await FileSystem.deleteAsync(partialUri, { idempotent: true });

  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const download = FileSystem.createDownloadResumable(getAgpeyaAudioUrl(hourId), partialUri, {
        headers: { Accept: 'audio/mpeg' },
      }, (progress) => {
        if (progress.totalBytesExpectedToWrite > 0) onProgress?.(progress.totalBytesWritten / progress.totalBytesExpectedToWrite);
      });
      const result = await download.downloadAsync();
      if (!result || result.status !== 200) throw new Error(`HTTP ${result?.status ?? 'cancelled'}`);
      const info = await FileSystem.getInfoAsync(partialUri);
      if (!info.exists || (info.size ?? 0) < 1024) throw new Error('ملف الصوت غير مكتمل');
      await FileSystem.deleteAsync(localUri, { idempotent: true });
      await FileSystem.moveAsync({ from: partialUri, to: localUri });
      onProgress?.(1);
      return localUri;
    } catch (cause) {
      lastError = cause;
      await FileSystem.deleteAsync(partialUri, { idempotent: true });
      if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, attempt * 1200));
    }
  }
  throw new Error(`تعذر تنزيل صوت ${hourId} بعد 3 محاولات: ${lastError instanceof Error ? lastError.message : 'تحقق من الاتصال'}`);
}

export async function deleteAgpeyaAudio(hourId: AgpeyaHourId): Promise<void> {
  await FileSystem.deleteAsync(await getLocalAgpeyaAudioPath(hourId), { idempotent: true });
}
