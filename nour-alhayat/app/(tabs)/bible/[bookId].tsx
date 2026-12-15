import { useEffect, useState } from 'react';
import { FlatList, View } from 'react-native';
import { Href, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '@/components/ui/AppText';
import { Card } from '@/components/ui/Card';
import { IconButton } from '@/components/ui/IconButton';
import { useTheme } from '@/providers/ThemeProvider';
import { getBookById } from '@/constants/bibleBooks';
import { getCachedAudioChapters } from '@/services/youversion/audio';

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default function ChapterPicker() {
  const params = useLocalSearchParams<{ bookId?: string | string[] }>();
  const bookId = firstParam(params.bookId) ?? '';
  const { theme } = useTheme();
  const router = useRouter();
  const book = getBookById(bookId);
  const chapters = book ? Array.from({ length: book.chapterCount }, (_, index) => index + 1) : [];
  const [cachedChapters, setCachedChapters] = useState<Set<number>>(new Set());

  useEffect(() => {
    let cancelled = false;
    void getCachedAudioChapters(bookId).then((cached) => {
      if (!cancelled) setCachedChapters(new Set(cached));
    });
    return () => { cancelled = true; };
  }, [bookId]);

  if (!book) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }}>
        <AppText variant="body" color="danger" style={{ padding: theme.spacing.xl }}>السفر غير موجود</AppText>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }} edges={['top']}>
      <View style={{ flexDirection: 'row', alignItems: 'center', padding: theme.spacing.sm }}>
        <IconButton name="chevron-forward" onPress={() => router.back()} />
        <AppText variant="title" style={{ flex: 1, textAlign: 'center' }}>{book.name}</AppText>
        <View style={{ width: 44 }} />
      </View>
      <FlatList
        data={chapters}
        numColumns={5}
        keyExtractor={(chapter) => String(chapter)}
        contentContainerStyle={{ padding: theme.spacing.lg }}
        columnWrapperStyle={{ gap: theme.spacing.sm, marginBottom: theme.spacing.sm }}
        renderItem={({ item }) => (
          <Card
            onPress={() => router.push({ pathname: '/(tabs)/bible/[bookId]/[chapter]', params: { bookId, chapter: String(item) } } as Href)}
            style={{ flex: 1, aspectRatio: 1, alignItems: 'center', justifyContent: 'center' }}
          >
            {cachedChapters.has(item) && <Ionicons name="checkmark-circle" size={12} color={theme.colors.success} style={{ position: 'absolute', top: 4, right: 4 }} />}
            <AppText variant="body" style={{ fontFamily: 'Cairo-SemiBold' }}>{item}</AppText>
          </Card>
        )}
      />
    </SafeAreaView>
  );
}
