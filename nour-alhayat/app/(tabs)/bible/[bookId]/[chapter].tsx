import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, View } from 'react-native';
import { Href, useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppText } from '@/components/ui/AppText';
import { IconButton } from '@/components/ui/IconButton';
import { Loading } from '@/components/ui/Loading';
import { useTheme } from '@/providers/ThemeProvider';
import { useBibleChapter } from '@/hooks/useBibleChapter';
import { getBookById } from '@/constants/bibleBooks';
import { AudioPlayerBar } from '@/components/player/AudioPlayerBar';
import { downloadAudio, getLocalAudioPath, isAudioCached } from '@/services/youversion/audio';

const FONT_KEY = '@nour/bible-font-size';

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default function ReadingScreen() {
  const params = useLocalSearchParams<{ bookId?: string | string[]; chapter?: string | string[] }>();
  const bookId = firstParam(params.bookId) ?? '';
  const chapterParam = firstParam(params.chapter) ?? '';
  const chapterNumber = Number.parseInt(chapterParam, 10);
  const book = getBookById(bookId);
  const { theme, mode, setMode } = useTheme();
  const router = useRouter();
  const { data, loading, error, fromCache } = useBibleChapter(bookId, chapterNumber);
  const [fontSize, setFontSize] = useState(20);
  const [showFontPanel, setShowFontPanel] = useState(false);
  const [audioUri, setAudioUri] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState(0);

  useEffect(() => {
    void AsyncStorage.getItem(FONT_KEY).then((value) => {
      if (value) {
        const storedSize = Number.parseInt(value, 10);
        if (Number.isFinite(storedSize)) setFontSize(Math.min(32, Math.max(16, storedSize)));
      }
    });
  }, []);

  const changeFont = (delta: number) => {
    const next = Math.min(32, Math.max(16, fontSize + delta));
    setFontSize(next);
    void AsyncStorage.setItem(FONT_KEY, String(next));
  };

  const startAudioDownload = async () => {
    setDownloading(true);
    setDownloadProgress(0);
    try {
      const uri = await downloadAudio(bookId, chapterNumber, setDownloadProgress);
      setAudioUri(uri);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'فشل تحميل الصوت';
      Alert.alert('خطأ', message);
    } finally {
      setDownloading(false);
    }
  };

  const handleListen = async () => {
    try {
      if (await isAudioCached(bookId, chapterNumber)) {
        setAudioUri(await getLocalAudioPath(bookId, chapterNumber));
        return;
      }
      Alert.alert('تحميل الصوت', 'سيتم تحميل الملف الصوتي. هل تريد المتابعة؟', [
        { text: 'إلغاء', style: 'cancel' },
        { text: 'تحميل وتشغيل', onPress: () => { void startAudioDownload(); } },
      ]);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'تعذر تجهيز الصوت';
      Alert.alert('خطأ', message);
    }
  };

  if (loading) return <Loading />;
  if (error || !data) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }}>
        <View style={{ padding: theme.spacing.xl }}>
          <IconButton name="chevron-forward" onPress={() => router.back()} />
          <AppText variant="body" color="danger" style={{ marginTop: theme.spacing.lg }}>
            {error ?? 'تعذر تحميل الإصحاح. تحقق من الاتصال أو مفتاح YouVersion.'}
          </AppText>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }} edges={['top']}>
      <View style={{ flexDirection: 'row', alignItems: 'center', padding: theme.spacing.sm }}>
        <IconButton name="chevron-forward" onPress={() => router.back()} />
        <AppText variant="title" style={{ flex: 1, textAlign: 'center' }}>{book?.name} {chapterNumber}</AppText>
        {downloading ? <ActivityIndicator color={theme.colors.primary} /> : <IconButton name="headset-outline" onPress={() => { void handleListen(); }} />}
        <IconButton name="text-outline" onPress={() => setShowFontPanel((visible) => !visible)} />
      </View>
      {downloading && (
        <View style={{ paddingHorizontal: theme.spacing.xl, paddingBottom: theme.spacing.sm }}>
          <AppText variant="caption" color="secondary" align="center">جارٍ تحميل الصوت {Math.round(downloadProgress * 100)}%</AppText>
          <View style={{ height: 4, marginTop: theme.spacing.xs, backgroundColor: theme.colors.border, borderRadius: theme.radius.full }}>
            <View style={{ height: 4, width: `${downloadProgress * 100}%`, backgroundColor: theme.colors.primary, borderRadius: theme.radius.full }} />
          </View>
        </View>
      )}
      {fromCache && <AppText variant="caption" color="tertiary" align="center">متاح من الذاكرة</AppText>}
      <ScrollView contentContainerStyle={{ padding: theme.spacing.xl, paddingBottom: 120 }}>
        {data.verses.map((verse) => (
          <View key={verse.number} style={{ flexDirection: 'row', marginBottom: theme.spacing.lg }}>
            <AppText variant="caption" color="accent" style={{ marginLeft: theme.spacing.sm, marginTop: theme.spacing.xs }}>{verse.number}</AppText>
            <AppText variant="bodyLarge" style={{ flex: 1, fontSize, lineHeight: fontSize * 1.6 }}>{verse.text}</AppText>
          </View>
        ))}
      </ScrollView>

      {showFontPanel && (
        <View style={{ position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: theme.colors.surface, padding: theme.spacing.xl, borderTopLeftRadius: theme.radius.xl, borderTopRightRadius: theme.radius.xl, flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center', ...theme.shadows.strong }}>
          <IconButton name="remove" onPress={() => changeFont(-2)} />
          <AppText variant="title">{fontSize}</AppText>
          <IconButton name="add" onPress={() => changeFont(2)} />
          <IconButton name={mode === 'dark' ? 'sunny' : 'moon'} onPress={() => setMode(mode === 'dark' ? 'light' : 'dark')} />
          <Pressable accessibilityRole="button" accessibilityLabel="إغلاق لوحة الخط" onPress={() => setShowFontPanel(false)}>
            <AppText variant="caption" color="secondary">إغلاق</AppText>
          </Pressable>
        </View>
      )}
      {audioUri && (
        <AudioPlayerBar
          key={audioUri}
          source={audioUri}
          title={`${book?.name ?? bookId} ${chapterNumber}`}
          subtitle="الكتاب المقدس - صوت"
          onClose={() => setAudioUri(null)}
          onEnded={() => {
            if (book && chapterNumber < book.chapterCount) {
              router.replace({ pathname: '/(tabs)/bible/[bookId]/[chapter]', params: { bookId, chapter: String(chapterNumber + 1) } } as Href);
            }
          }}
        />
      )}
    </SafeAreaView>
  );
}
