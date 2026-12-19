import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import { audioMix, exportWithCover } from 'rns-audiomix';

export type RemixExportOptions = {
  deckAUri: string;
  deckBUri: string;
  deckAVolume: number;
  deckBVolume: number;
  crossfader: number;
};

export async function exportRemix(options: RemixExportOptions, onProgress?: (value: number) => void): Promise<string> {
  const directory = FileSystem.documentDirectory ?? '';
  const stamp = Date.now();
  const leftGain = Math.max(0.05, Math.cos(options.crossfader * Math.PI * 0.5));
  const rightGain = Math.max(0.05, Math.sin(options.crossfader * Math.PI * 0.5));
  const mixedPath = `${directory}remix-mix-${stamp}.wav`;
  const outputPath = `${directory}nour-remix-${stamp}.${Platform.OS === 'android' ? 'wav' : 'mp3'}`;
  const mixedUri = await audioMix({
    inputUris: [options.deckAUri, options.deckBUri],
    outputPath: mixedPath,
    delayMsList: [0, 0],
    volumeList: [options.deckAVolume * leftGain, options.deckBVolume * rightGain],
    eqList: [
      { low: 1, mid: 1, high: 1, reverb: 1 },
      { low: 1, mid: 1, high: 1, reverb: 1 },
    ],
    masterEq: { low: 1, mid: 1, high: 1, reverb: 1 },
    syncValue: 0,
  });
  try {
    const outputUri = await exportWithCover({ audioUri: mixedUri, imageUri: '', logoUri: '', outputPath, onProgress });
    await FileSystem.deleteAsync(mixedUri, { idempotent: true });
    return outputUri;
  } catch {
    // Cover embedding is optional. A valid mixed WAV is still a successful
    // remix and is more useful than failing the whole export on empty artwork.
    return mixedUri;
  }
}
