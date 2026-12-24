import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, FlatList, Image, Pressable, View } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from '@/components/ui/AppText';
import { Card } from '@/components/ui/Card';
import { IconButton } from '@/components/ui/IconButton';
import { useTheme } from '@/providers/ThemeProvider';
import { DownloadedHymn, HymnVideo } from '@/types/hymn';
import { addToLibrary, getLibrary, removeFromLibrary } from '@/services/storage/hymnsLibrary';
import { getHymnQueue, getLikedHymns } from '@/services/storage/hymnPreferences';
import { createHymnPlaylist, getHymnPlaylists } from '@/services/storage/hymnPlaylists';
import { downloadHymnMedia, isHymnDownloaded } from '@/services/hymns/downloader';

type LibraryTab = 'downloads' | 'liked' | 'queue' | 'artists' | 'playlists';
type LibraryItem = DownloadedHymn | HymnVideo;

export default function HymnsLibrary() {
  const { theme } = useTheme();
  const router = useRouter();
  const [items, setItems] = useState<DownloadedHymn[]>([]);
  const [liked, setLiked] = useState<HymnVideo[]>([]);
  const [queue, setQueue] = useState<HymnVideo[]>([]);
  const [artists, setArtists] = useState<string[]>([]);
  const [playlists, setPlaylists] = useState<{ id: string; name: string; items: HymnVideo[] }[]>([]);
  const [smartDownloading, setSmartDownloading] = useState(false);
  const [tab, setTab] = useState<LibraryTab>('downloads');
  const load = useCallback(async () => {
    const [downloads, likedItems, queueItems, playlistItems] = await Promise.all([getLibrary(), getLikedHymns(), getHymnQueue(), getHymnPlaylists()]);
    setItems(downloads); setLiked(likedItems); setQueue(queueItems);
    setArtists([...new Set([...downloads, ...likedItems, ...queueItems].map((item) => item.channelTitle).filter(Boolean))]);
    setPlaylists(playlistItems);
  }, []);
  useEffect(() => { void load(); }, [load]);
  const deleteItem = (item: DownloadedHymn) => Alert.alert('حذف', `حذف "${item.title}"؟`, [
    { text: 'إلغاء', style: 'cancel' },
    { text: 'حذف', style: 'destructive', onPress: async () => { await removeFromLibrary(item.videoId, item.type); await load(); } },
  ]);
  const visibleItems = useMemo<LibraryItem[]>(() => tab === 'downloads' ? items : tab === 'liked' ? liked : queue, [items, liked, queue, tab]);
  const downloadSmart = async () => {
    if (smartDownloading) return;
    setSmartDownloading(true);
    try {
      const candidates = liked.slice(0, 10);
      for (const hymn of candidates) {
        if (await isHymnDownloaded(hymn.videoId, 'audio') && await isHymnDownloaded(hymn.videoId, 'video')) continue;
        const media = await downloadHymnMedia(hymn);
        await removeFromLibrary(hymn.videoId, 'video').catch(() => undefined);
        await addToLibrary({ ...hymn, type: 'video', localUri: media.videoUri, downloadedAt: Date.now() });
      }
      await load();
      Alert.alert('اكتمل التنزيل الذكي', 'تم تحديث ما يصل إلى 10 ترانيم من المفضلة.');
    } catch (error) {
      Alert.alert('تعذر التنزيل الذكي', error instanceof Error ? error.message : 'تحقق من الاتصال.');
    } finally { setSmartDownloading(false); }
  };

  return <SafeAreaView style={{ flex: 1, backgroundColor: '#0F0F0F' }} edges={['top']}>
    <View style={{ flexDirection: 'row', alignItems: 'center', padding: 12 }}><IconButton name="chevron-forward" color="#FFF" onPress={() => router.back()} /><AppText variant="title" style={{ flex: 1, textAlign: 'center', color: '#FFF', fontFamily: 'Cairo-SemiBold' }}>مكتبتي</AppText><IconButton name="cloud-download-outline" color={smartDownloading ? '#FF0033' : '#FFF'} onPress={() => { void downloadSmart(); }} /><IconButton name="add" color="#FFF" onPress={async () => { await createHymnPlaylist(`قائمة جديدة ${playlists.length + 1}`); await load(); }} /></View>
    <View style={{ flexDirection: 'row', paddingHorizontal: 12, paddingBottom: 8, gap: 8 }}>
      {([['downloads', 'التنزيلات'], ['liked', 'المفضلة'], ['queue', 'الطابور'], ['artists', 'الفنانون'], ['playlists', 'القوائم']] as const).map(([value, label]) => <Pressable key={value} onPress={() => setTab(value)} style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 6, backgroundColor: tab === value ? '#FF0033' : '#272727' }}><AppText variant="caption" style={{ color: '#FFF' }}>{label}</AppText></Pressable>)}
    </View>
    {tab === 'artists' ? <FlatList data={artists} keyExtractor={(artist) => artist} contentContainerStyle={{ padding: 16, flexGrow: artists.length === 0 ? 1 : undefined }} renderItem={({ item }) => <Card style={{ marginBottom: 10, flexDirection: 'row', alignItems: 'center' }}><Ionicons name="person-circle-outline" size={34} color={theme.colors.primary} /><AppText variant="body" style={{ marginLeft: 10 }}>{item}</AppText></Card>} ListEmptyComponent={<View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 }}><AppText variant="body" color="secondary" align="center">سيظهر الفنانون بعد حفظ أو تنزيل ترانيم.</AppText></View>} /> : tab === 'playlists' ? <FlatList data={playlists} keyExtractor={(playlist) => playlist.id} contentContainerStyle={{ padding: 16, flexGrow: playlists.length === 0 ? 1 : undefined }} renderItem={({ item }) => <Card style={{ marginBottom: 10, flexDirection: 'row', alignItems: 'center' }}><Ionicons name="albums-outline" size={30} color={theme.colors.primary} /><View style={{ marginLeft: 10 }}><AppText variant="body">{item.name}</AppText><AppText variant="caption" color="tertiary">{item.items.length} ترنيمة</AppText></View></Card>} ListEmptyComponent={<View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 }}><AppText variant="body" color="secondary" align="center">أنشئ قائمة تشغيل من زر +.</AppText></View>} /> : <FlatList data={visibleItems} keyExtractor={(item, index) => 'type' in item ? `${item.videoId}-${item.type}` : `${item.videoId}-${index}`} contentContainerStyle={{ padding: 16, flexGrow: visibleItems.length === 0 ? 1 : undefined }} renderItem={({ item }) => <LibraryRow item={item} theme={theme} onOpen={() => router.push({ pathname: '/(tabs)/hymns/[videoId]', params: { videoId: item.videoId, title: item.title, localUri: 'type' in item && item.type === 'video' ? `${FileSystem.documentDirectory}hymns-audio/${item.videoId}.mp3` : 'localUri' in item ? item.localUri : undefined } })} onDelete={'type' in item ? () => deleteItem(item) : undefined} />} ListEmptyComponent={<View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="folder-open-outline" size={48} color={theme.colors.textTertiary} /><AppText variant="body" color="secondary" style={{ marginTop: 12 }}>{tab === 'downloads' ? 'لا توجد ترانيم محفوظة' : tab === 'liked' ? 'لم تضف ترانيم للمفضلة بعد' : 'الطابور فارغ'}</AppText></View>} />}
  </SafeAreaView>;
}

function LibraryRow({ item, theme, onOpen, onDelete }: { item: LibraryItem; theme: ReturnType<typeof useTheme>['theme']; onOpen: () => void; onDelete?: () => void }) {
  const downloaded = 'type' in item;
  return <Card style={{ marginBottom: 10, padding: 0, overflow: 'hidden' }}><Pressable onPress={onOpen} style={{ flexDirection: 'row', minHeight: 76 }}>
    <Image source={{ uri: item.thumbnail }} style={{ width: 110, height: 76, backgroundColor: theme.colors.surfaceElevated }} /><View style={{ flex: 1, padding: 10, justifyContent: 'center' }}><AppText variant="bodySmall" style={{ fontFamily: 'Cairo-SemiBold' }} numberOfLines={2}>{item.title}</AppText><View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 }}><Ionicons name={downloaded ? 'download-outline' : 'heart-outline'} size={12} color={theme.colors.textTertiary} /><AppText variant="caption" color="tertiary">{downloaded ? 'محفوظ أوفلاين' : item.channelTitle || 'ترنيمة'}</AppText></View></View>{onDelete && <View style={{ justifyContent: 'center', paddingRight: 4 }}><IconButton name="trash-outline" size={18} color={theme.colors.danger} onPress={onDelete} /></View>}
  </Pressable></Card>;
}
