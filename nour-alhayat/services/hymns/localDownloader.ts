import { Platform } from 'react-native';

type DownloadTask = {
  addListener: (event: 'progress' | 'completed' | 'error', listener: (payload: { percent?: number; path?: string }) => void) => void;
};
type YtDlpModule = { download: (options: Record<string, unknown>) => Promise<DownloadTask> };
declare const require: (moduleName: string) => YtDlpModule;

/** Optional Android Development Build path. The dependency is intentionally not bundled in Expo Go. */
export async function downloadHymnLocally(videoId: string, type: 'video' | 'audio', onProgress?: (progress: number) => void): Promise<string> {
  if (Platform.OS !== 'android') throw new Error('التنزيل المحلي متاح على Android فقط');
  let ytdlp: YtDlpModule;
  try { ytdlp = require('ytdlp-react-native'); } catch { throw new Error('ثبّت ytdlp-react-native وشغّل Development Build لاستخدام التنزيل المحلي'); }
  const task = await ytdlp.download({ url: `https://www.youtube.com/watch?v=${videoId}`, format: type === 'audio' ? 'bestaudio' : 'best[height<=720]', output: { directory: type === 'audio' ? 'HymnsAudio' : 'HymnsVideo', filename: `${videoId}.%(ext)s` } });
  task.addListener('progress', (payload) => onProgress?.((payload.percent ?? 0) / 100));
  return new Promise((resolve, reject) => {
    task.addListener('completed', (payload) => payload.path ? resolve(payload.path) : reject(new Error('لم يُرجع التنزيل المحلي مسار الملف')));
    task.addListener('error', () => reject(new Error('فشل التنزيل المحلي')));
  });
}
