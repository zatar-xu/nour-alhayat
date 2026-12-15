import { useCallback, useEffect, useState } from 'react';
import { Alert, FlatList, Image, Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from '@/components/ui/AppText';
import { Card } from '@/components/ui/Card';
import { IconButton } from '@/components/ui/IconButton';
import { useTheme } from '@/providers/ThemeProvider';
import { DownloadedHymn } from '@/types/hymn';
import { getLibrary, removeFromLibrary } from '@/services/storage/hymnsLibrary';

export default function HymnsLibrary() {
  const { theme } = useTheme();
  const router = useRouter();
  const [items, setItems] = useState<DownloadedHymn[]>([]);
  const load = useCallback(async () => setItems(await getLibrary()), []);
  useEffect(() => { void load(); }, [load]);
  const deleteItem = (item: DownloadedHymn) => Alert.alert('حذف', `حذف "${item.title}"؟`, [
    { text: 'إلغاء', style: 'cancel' },
    { text: 'حذف', style: 'destructive', onPress: async () => { await removeFromLibrary(item.videoId, item.type); await load(); } },
  ]);

  return <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }} edges={['top']}>
    <View style={{ flexDirection: 'row', alignItems: 'center', padding: 8 }}><IconButton name="chevron-forward" onPress={() => router.back()} /><AppText variant="title" style={{ flex: 1, textAlign: 'center' }}>مكتبتي</AppText><View style={{ width: 44 }} /></View>
    <FlatList data={items} keyExtractor={(item) => `${item.videoId}-${item.type}`} contentContainerStyle={{ padding: 16, flexGrow: items.length === 0 ? 1 : undefined }}
      renderItem={({ item }) => <Card style={{ marginBottom: 10, padding: 0, overflow: 'hidden' }}><Pressable onPress={() => router.push({ pathname: '/(tabs)/hymns/[videoId]', params: { videoId: item.videoId, title: item.title, localUri: item.localUri } })} style={{ flexDirection: 'row', minHeight: 76 }}>
        <Image source={{ uri: item.thumbnail }} style={{ width: 110, height: 76, backgroundColor: theme.colors.surfaceElevated }} /><View style={{ flex: 1, padding: 10, justifyContent: 'center' }}><AppText variant="bodySmall" style={{ fontFamily: 'Cairo-SemiBold' }} numberOfLines={2}>{item.title}</AppText><View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 }}><Ionicons name={item.type === 'audio' ? 'headset-outline' : 'videocam-outline'} size={12} color={theme.colors.textTertiary} /><AppText variant="caption" color="tertiary">{item.type === 'audio' ? 'صوت' : 'فيديو'}</AppText></View></View><View style={{ justifyContent: 'center', paddingRight: 4 }}><IconButton name="trash-outline" size={18} color={theme.colors.danger} onPress={() => deleteItem(item)} /></View>
      </Pressable></Card>}
      ListEmptyComponent={<View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="folder-open-outline" size={48} color={theme.colors.textTertiary} /><AppText variant="body" color="secondary" style={{ marginTop: 12 }}>لا توجد ترانيم محفوظة</AppText></View>}
    />
  </SafeAreaView>;
}
