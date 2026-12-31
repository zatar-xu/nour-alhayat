import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';
import { downloadHymn, isHymnDownloaded } from '@/services/hymns/downloader';
import { HymnVideo } from '@/types/hymn';

/** Package used by the current Mixxx Android port (JaviLabarumDJ). */
export const MIXXX_ANDROID_PACKAGE = 'org.mixxx';
export const MIXXX_ANDROID_DOWNLOAD_URL =
  'https://github.com/JaviLabarumDJ/mixxx-android/releases/latest';

const FLAG_GRANT_READ_URI_PERMISSION = 0x00000001;
const FLAG_ACTIVITY_NEW_TASK = 0x10000000;

export type MixxxOpenResult =
  | { opened: true; audioUri: string }
  | { opened: false; reason: 'web' | 'not-installed' | 'unsupported' | 'invalid-file' };

/**
 * Ensures only the MP3 track is cached and hands it to Mixxx as a content URI.
 * ACTION_VIEW is attempted first so the Mixxx deck can load the track directly;
 * ACTION_SEND is the compatibility fallback for builds that expose a share
 * receiver instead of a VIEW receiver.
 */
export async function openHymnInMixxx(hymn: HymnVideo): Promise<MixxxOpenResult> {
  if (Platform.OS !== 'android') return { opened: false, reason: 'unsupported' };

  const audioUri = await isHymnDownloaded(hymn.videoId, 'audio')
    ? `${FileSystem.documentDirectory}hymns-audio/${hymn.videoId}.mp3`
    : await downloadHymn(hymn, 'audio');
  const info = await FileSystem.getInfoAsync(audioUri);
  if (!info.exists || (info.size ?? 0) < 1024) return { opened: false, reason: 'invalid-file' };

  // Android 7+ requires a content:// URI for cross-application reads.
  const contentUri = await FileSystem.getContentUriAsync(audioUri);
  const common = {
    data: contentUri,
    type: 'audio/mpeg',
    packageName: MIXXX_ANDROID_PACKAGE,
    flags: FLAG_GRANT_READ_URI_PERMISSION | FLAG_ACTIVITY_NEW_TASK,
  };

  try {
    await IntentLauncher.startActivityAsync('android.intent.action.VIEW', common);
    return { opened: true, audioUri };
  } catch {
    try {
      await IntentLauncher.startActivityAsync('android.intent.action.SEND', {
        ...common,
        extra: { 'android.intent.extra.STREAM': contentUri },
      });
      return { opened: true, audioUri };
    } catch {
      return { opened: false, reason: 'not-installed' };
    }
  }
}
