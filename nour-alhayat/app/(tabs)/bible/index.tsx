import { SectionList } from 'react-native';
import { Href, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '@/components/ui/AppText';
import { Card } from '@/components/ui/Card';
import { useTheme } from '@/providers/ThemeProvider';
import { BIBLE_BOOKS } from '@/constants/bibleBooks';

export default function BibleHome() {
  const { theme } = useTheme();
  const router = useRouter();
  const sections = [
    { title: 'العهد القديم', data: BIBLE_BOOKS.filter((book) => book.testament === 'OT') },
    { title: 'العهد الجديد', data: BIBLE_BOOKS.filter((book) => book.testament === 'NT') },
  ];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }} edges={['top']}>
      <SectionList
        sections={sections}
        keyExtractor={(book) => book.id}
        contentContainerStyle={{ padding: theme.spacing.lg }}
        ListHeaderComponent={<AppText variant="heading" style={{ marginBottom: theme.spacing.lg }}>الكتاب المقدس</AppText>}
        renderSectionHeader={({ section }) => (
          <AppText variant="title" style={{ marginTop: theme.spacing.lg, marginBottom: theme.spacing.sm }}>{section.title}</AppText>
        )}
        renderItem={({ item }) => (
          <Card
            onPress={() => router.push({ pathname: '/(tabs)/bible/[bookId]', params: { bookId: item.id } } as Href)}
            style={{ marginBottom: theme.spacing.sm }}
          >
            <AppText variant="body" style={{ fontFamily: 'Cairo-SemiBold' }}>{item.name}</AppText>
          </Card>
        )}
        stickySectionHeadersEnabled={false}
      />
    </SafeAreaView>
  );
}
