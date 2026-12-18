import { useState } from 'react';
import { FlatList, Image, Pressable, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from '@/components/ui/AppText';
import { IconButton } from '@/components/ui/IconButton';
import { Loading } from '@/components/ui/Loading';
import { useTheme } from '@/providers/ThemeProvider';
import { useHymnSearch } from '@/hooks/useHymnSearch';
import { HymnVideo } from '@/types/hymn';
import { saveHymnNavigation } from '@/services/storage/hymnNavigation';
import Animated, { FadeInDown } from 'react-native-reanimated';

const SUGGESTIONS = ['من أجل', 'يا رب ارحم', 'تعال يا يسوع', 'ترنيمة العذراء', 'تسبحة'];
const MUSIC_RED = '#FF0033';

export default function HymnsHome() {
  const { theme } = useTheme();
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [section, setSection] = useState<'home' | 'explore'>('home');
  const { results, loading, error, fromCache, search } = useHymnSearch();

  const submitSearch = () => void search(query);
  const openVideo = (video: HymnVideo) => {
    void saveHymnNavigation(results, video.videoId);
    router.push({ pathname: '/(tabs)/hymns/[videoId]', params: { videoId: video.videoId, title: video.title } });
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#0F0F0F' }}>
      <View style={{ paddingHorizontal: 18, paddingTop: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 18 }}><View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 }}><View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: MUSIC_RED, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="musical-notes" size={17} color="#FFF" /></View><AppText variant="heading" style={{ color: '#FFF', fontFamily: 'Cairo-SemiBold' }}>Music</AppText></View><IconButton name="folder-open-outline" color="#FFF" onPress={() => router.push('/(tabs)/hymns/library')} /></View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#242424', borderRadius: 6, paddingHorizontal: 12, paddingVertical: 4 }}>
          <Ionicons name="search" size={18} color={theme.colors.textTertiary} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={submitSearch}
            placeholder="ابحث عن فنانين أو ترانيم أو ألبومات"
            placeholderTextColor="#A7A7A7"
            returnKeyType="search"
            textAlign="right"
            style={{ flex: 1, color: '#FFF', fontFamily: 'Cairo-Regular', fontSize: 14, paddingVertical: 10 }}
          />
          {query.length > 0 && <IconButton name="close-circle" size={18} onPress={() => setQuery('')} />}
        </View>

        <View style={{ flexDirection: 'row-reverse', gap: 24, marginTop: 18, borderBottomWidth: 1, borderBottomColor: '#2B2B2B' }}>
          {([['home', 'الرئيسية'], ['explore', 'استكشاف']] as const).map(([value, label]) => <Pressable key={value} onPress={() => setSection(value)} style={{ paddingBottom: 10, borderBottomWidth: 2, borderBottomColor: section === value ? '#FF0033' : 'transparent' }}><AppText variant="bodySmall" style={{ color: section === value ? '#FFF' : '#A7A7A7', fontFamily: 'Cairo-SemiBold' }}>{label}</AppText></Pressable>)}
          <Pressable onPress={() => router.push('/(tabs)/hymns/library')} style={{ paddingBottom: 10 }}><AppText variant="bodySmall" style={{ color: '#A7A7A7', fontFamily: 'Cairo-SemiBold' }}>مكتبتي</AppText></Pressable>
        </View>

        {section === 'explore' && results.length === 0 && !loading && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16, marginBottom: 4 }}>
            {SUGGESTIONS.map((suggestion) => (
              <Pressable key={suggestion} onPress={() => { setQuery(suggestion); void search(suggestion); }} style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 6, backgroundColor: '#272727' }}>
                <AppText variant="caption" style={{ color: '#FFF' }}>{suggestion}</AppText>
              </Pressable>
            ))}
          </View>
        )}
        {fromCache && <AppText variant="caption" style={{ color: '#9E9E9E', marginTop: 8 }}>نتائج محفوظة</AppText>}
        {results.length > 0 && <>
          <AppText variant="title" style={{ color: '#FFF', marginTop: 24, marginBottom: 10, fontFamily: 'Cairo-SemiBold' }}>استمع مرة أخرى</AppText>
          <FlatList horizontal inverted data={results.slice(0, 8)} keyExtractor={(item) => `listen-${item.videoId}`} showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14 }} renderItem={({ item }) => <Pressable onPress={() => openVideo(item)} style={{ width: 132 }}><Image source={{ uri: item.thumbnail }} style={{ width: 132, height: 132, borderRadius: 6, backgroundColor: '#242424' }} /><AppText variant="caption" numberOfLines={2} style={{ color: '#FFF', marginTop: 6 }}>{item.title}</AppText></Pressable>} />
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 24, marginBottom: 8 }}><AppText variant="title" style={{ color: '#FFF', fontFamily: 'Cairo-SemiBold' }}>اختيارات سريعة</AppText><Pressable onPress={submitSearch}><AppText variant="caption" style={{ color: '#A7A7A7' }}>المزيد</AppText></Pressable></View>
          <FlatList horizontal inverted data={results.slice(1, 7)} keyExtractor={(item) => `mix-${item.videoId}`} showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14 }} renderItem={({ item }) => <Pressable onPress={() => openVideo(item)} style={{ width: 132 }}><Image source={{ uri: item.thumbnail }} style={{ width: 132, height: 132, borderRadius: 6, backgroundColor: '#242424' }} /><AppText variant="caption" numberOfLines={2} style={{ color: '#FFF', marginTop: 6 }}>{item.title}</AppText><AppText variant="caption" numberOfLines={1} style={{ color: '#9E9E9E' }}>مزيج لك</AppText></Pressable>} />
          <AppText variant="title" style={{ color: '#FFF', marginTop: 24, marginBottom: 10, fontFamily: 'Cairo-SemiBold' }}>قوائم مقترحة</AppText>
          <FlatList horizontal inverted data={results.slice(2, 8)} keyExtractor={(item) => `recommend-${item.videoId}`} showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14 }} renderItem={({ item }) => <Pressable onPress={() => openVideo(item)} style={{ width: 168 }}><Image source={{ uri: item.thumbnail }} style={{ width: 168, height: 104, borderRadius: 6, backgroundColor: '#242424' }} /><AppText variant="caption" numberOfLines={2} style={{ color: '#FFF', marginTop: 6 }}>{item.title}</AppText><AppText variant="caption" style={{ color: '#9E9E9E' }}>قائمة تشغيل • نور الحياة</AppText></Pressable>} />
        </>}
      </View>

      {loading ? <Loading message="جارٍ البحث..." /> : error ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <Ionicons name="alert-circle-outline" size={48} color={theme.colors.danger} />
          <AppText variant="body" style={{ color: MUSIC_RED, marginTop: 12, textAlign: 'center' }}>{error}</AppText>
        </View>
      ) : <FlatList
        data={results}
        keyExtractor={(video) => video.videoId}
        contentContainerStyle={{ paddingBottom: 120, flexGrow: results.length === 0 ? 1 : undefined }}
        renderItem={({ item, index }) => <Animated.View entering={FadeInDown.delay(index * 30).duration(250)}><VideoCard video={item} onPress={() => openVideo(item)} /></Animated.View>}
        ListEmptyComponent={<View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 }}><Ionicons name="musical-notes-outline" size={48} color={theme.colors.textTertiary} /><AppText variant="body" color="secondary" style={{ marginTop: 12 }}>ابحث عن ترنيمة لتبدأ</AppText></View>}
      />}
    </SafeAreaView>
  );
}

function VideoCard({ video, onPress }: { video: HymnVideo; onPress: () => void }) {
  return <Pressable onPress={onPress} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, paddingVertical: 9, opacity: pressed ? 0.7 : 1 })}>
    <Image source={{ uri: video.thumbnail }} style={{ width: 58, height: 58, borderRadius: 4, backgroundColor: '#242424' }} resizeMode="cover" />
    <View style={{ flex: 1, marginHorizontal: 12 }}><AppText variant="bodySmall" style={{ color: '#FFF', fontFamily: 'Cairo-SemiBold' }} numberOfLines={2}>{video.title}</AppText><AppText variant="caption" style={{ color: '#9E9E9E', marginTop: 3 }} numberOfLines={1}>{video.channelTitle || 'ترنيمة'}</AppText></View>
    <Ionicons name="ellipsis-vertical" size={20} color="#BDBDBD" />
  </Pressable>;
}
