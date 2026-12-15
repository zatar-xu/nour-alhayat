import { useState } from 'react';
import { FlatList, Image, Pressable, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from '@/components/ui/AppText';
import { Card } from '@/components/ui/Card';
import { IconButton } from '@/components/ui/IconButton';
import { Loading } from '@/components/ui/Loading';
import { useTheme } from '@/providers/ThemeProvider';
import { useHymnSearch } from '@/hooks/useHymnSearch';
import { HymnVideo } from '@/types/hymn';
import Animated, { FadeInDown } from 'react-native-reanimated';

const SUGGESTIONS = ['من أجل', 'يا رب ارحم', 'تعال يا يسوع', 'ترنيمة العذراء', 'تسبحة'];

export default function HymnsHome() {
  const { theme } = useTheme();
  const router = useRouter();
  const [query, setQuery] = useState('');
  const { results, loading, error, fromCache, search } = useHymnSearch();

  const submitSearch = () => void search(query);
  const openVideo = (video: HymnVideo) => {
    router.push({ pathname: '/(tabs)/hymns/[videoId]', params: { videoId: video.videoId, title: video.title } });
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <View style={{ paddingHorizontal: 16, paddingTop: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}><AppText variant="heading" style={{ flex: 1 }}>الترانيم</AppText><IconButton name="folder-open-outline" onPress={() => router.push('/(tabs)/hymns/library')} /></View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: theme.colors.surface, borderRadius: theme.radius.lg, paddingHorizontal: 12, paddingVertical: 4, borderWidth: 0.5, borderColor: theme.colors.border }}>
          <Ionicons name="search" size={18} color={theme.colors.textTertiary} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={submitSearch}
            placeholder="ابحث عن ترنيمة..."
            placeholderTextColor={theme.colors.textTertiary}
            returnKeyType="search"
            textAlign="right"
            style={{ flex: 1, color: theme.colors.textPrimary, fontFamily: 'Cairo-Regular', fontSize: 15, paddingVertical: 8 }}
          />
          {query.length > 0 && <IconButton name="close-circle" size={18} onPress={() => setQuery('')} />}
        </View>

        {results.length === 0 && !loading && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16 }}>
            {SUGGESTIONS.map((suggestion) => (
              <Pressable key={suggestion} onPress={() => { setQuery(suggestion); void search(suggestion); }} style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: theme.radius.full, backgroundColor: theme.colors.surfaceElevated, borderWidth: 0.5, borderColor: theme.colors.border }}>
                <AppText variant="caption" color="secondary">{suggestion}</AppText>
              </Pressable>
            ))}
          </View>
        )}
        {fromCache && <AppText variant="caption" color="tertiary" style={{ marginTop: 8 }}>نتائج محفوظة (قد لا تكون محدثة)</AppText>}
      </View>

      {loading ? <Loading message="جارٍ البحث..." /> : error ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <Ionicons name="alert-circle-outline" size={48} color={theme.colors.danger} />
          <AppText variant="body" color="danger" style={{ marginTop: 12, textAlign: 'center' }}>{error}</AppText>
        </View>
      ) : <FlatList
        data={results}
        keyExtractor={(video) => video.videoId}
        contentContainerStyle={{ padding: 16, paddingBottom: 120, flexGrow: results.length === 0 ? 1 : undefined }}
        renderItem={({ item, index }) => <Animated.View entering={FadeInDown.delay(index * 30).duration(250)}><VideoCard video={item} onPress={() => openVideo(item)} /></Animated.View>}
        ListEmptyComponent={<View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 }}><Ionicons name="musical-notes-outline" size={48} color={theme.colors.textTertiary} /><AppText variant="body" color="secondary" style={{ marginTop: 12 }}>ابحث عن ترنيمة لتبدأ</AppText></View>}
      />}
    </SafeAreaView>
  );
}

function VideoCard({ video, onPress }: { video: HymnVideo; onPress: () => void }) {
  const { theme } = useTheme();
  return <Card onPress={onPress} style={{ marginBottom: 12, padding: 0, overflow: 'hidden' }}>
    <View style={{ flexDirection: 'row', minHeight: 88 }}>
      <Image source={{ uri: video.thumbnail }} style={{ width: 140, height: 88, backgroundColor: theme.colors.surfaceElevated }} resizeMode="cover" />
      <View style={{ flex: 1, padding: 12, justifyContent: 'center' }}>
        <AppText variant="bodySmall" style={{ fontFamily: 'Cairo-SemiBold' }} numberOfLines={2}>{video.title}</AppText>
        <AppText variant="caption" color="tertiary" numberOfLines={1} style={{ marginTop: 4 }}>{video.channelTitle}</AppText>
      </View>
      <View style={{ justifyContent: 'center', paddingRight: 8 }}><Ionicons name="play-circle" size={32} color={theme.colors.primary} /></View>
    </View>
  </Card>;
}
