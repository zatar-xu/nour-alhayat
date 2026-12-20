export type RemixExportOptions = {
  deckAUri: string;
  deckBUri: string;
  deckAVolume: number;
  deckBVolume: number;
  crossfader: number;
};

export async function exportRemix(_options: RemixExportOptions, _onProgress?: (value: number) => void): Promise<string> {
  throw new Error('تصدير الريمكس متاح في تطبيق Android/iOS فقط');
}
