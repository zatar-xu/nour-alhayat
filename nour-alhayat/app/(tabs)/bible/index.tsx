import { useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, TextInput, View } from 'react-native';
import { Href, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from '@/components/ui/AppText';
import { Card } from '@/components/ui/Card';
import { IconButton } from '@/components/ui/IconButton';
import { useTheme } from '@/providers/ThemeProvider';
import { BIBLE_BOOKS } from '@/constants/bibleBooks';

type Testament = 'OT' | 'NT';

export default function BibleHome() {
  const { theme } = useTheme();
  const router = useRouter();
  const [testament, setTestament] = useState<Testament>('OT');
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState('');
  const books = useMemo(() => BIBLE_BOOKS.filter((book) => book.testament === testament && (!search.trim() || book.name.includes(search.trim()) || book.nameEn.toLowerCase().includes(search.trim().toLowerCase()))), [search, testament]);
  const label = testament === 'OT' ? 'العهد القديم' : 'العهد الجديد';

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }} edges={['top']}>
      <FlatList
        data={books}
        keyExtractor={(book) => book.id}
        contentContainerStyle={{ padding: theme.spacing.lg, paddingBottom: 120 }}
        ListHeaderComponent={<View>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: theme.spacing.lg }}>
            <View style={{ flex: 1 }}><AppText variant="heading">الكتاب المقدس</AppText><AppText variant="caption" color="secondary" style={{ marginTop: 2 }}>{books.length} سفرًا • اختر العهد لعرض أسفاره</AppText></View>
            <IconButton name={searchOpen ? 'close' : 'search-outline'} accessibilityLabel="بحث في أسفار الكتاب المقدس" onPress={() => { setSearchOpen((value) => !value); if (searchOpen) setSearch(''); }} />
          </View>
          {searchOpen && <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radius.md, paddingHorizontal: theme.spacing.md, marginBottom: theme.spacing.md }}><Ionicons name="search" size={18} color={theme.colors.textTertiary} /><TextInput autoFocus value={search} onChangeText={setSearch} placeholder="ابحث عن سفر..." placeholderTextColor={theme.colors.textTertiary} style={{ flex: 1, color: theme.colors.textPrimary, fontFamily: 'Cairo-Regular', textAlign: 'right', paddingVertical: 10, marginHorizontal: 8 }} /></View>}
          <Pressable accessibilityRole="button" accessibilityLabel="اختيار العهد" onPress={() => setMenuOpen(true)} style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.surfaceElevated, borderWidth: 1, borderColor: theme.colors.primary, borderRadius: theme.radius.lg, paddingHorizontal: theme.spacing.lg, paddingVertical: theme.spacing.md, marginBottom: theme.spacing.lg }}>
            <Ionicons name="chevron-down" size={20} color={theme.colors.primary} />
            <View style={{ flex: 1, marginRight: theme.spacing.md }}><AppText variant="caption" color="secondary">العهد المختار</AppText><AppText variant="body" style={{ fontFamily: 'Cairo-SemiBold', marginTop: 2 }}>{label}</AppText></View>
            <Ionicons name={testament === 'OT' ? 'book-outline' : 'book'} size={28} color={theme.colors.primary} />
          </Pressable>
          <View style={{ flexDirection: 'row-reverse', gap: theme.spacing.sm, marginBottom: theme.spacing.md }}>
            {([['OT', 'العهد القديم'], ['NT', 'العهد الجديد']] as const).map(([value, text]) => <Pressable key={value} onPress={() => setTestament(value)} style={{ flex: 1, alignItems: 'center', paddingVertical: theme.spacing.sm, borderRadius: theme.radius.full, backgroundColor: testament === value ? theme.colors.primary : theme.colors.surface }}><AppText variant="caption" style={{ color: testament === value ? theme.colors.surface : theme.colors.textSecondary, fontFamily: 'Cairo-SemiBold' }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{text}</AppText></Pressable>)}
          </View>
        </View>}
        renderItem={({ item, index }) => <Card onPress={() => router.push({ pathname: '/(tabs)/bible/[bookId]', params: { bookId: item.id } } as Href)} style={{ marginBottom: theme.spacing.sm, flexDirection: 'row', alignItems: 'center' }}>
          <View style={{ width: 40, height: 40, borderRadius: theme.radius.md, backgroundColor: theme.colors.surfaceElevated, alignItems: 'center', justifyContent: 'center', marginLeft: theme.spacing.md }}><AppText variant="caption" color="accent">{index + 1}</AppText></View>
          <View style={{ flex: 1 }}><AppText variant="body" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={{ fontFamily: 'Cairo-SemiBold' }}>{item.name}</AppText><AppText variant="caption" color="tertiary" numberOfLines={1}>{item.chapterCount} إصحاحًا</AppText></View>
          <Ionicons name="chevron-back" size={18} color={theme.colors.textTertiary} />
        </Card>}
      />
      <Modal visible={menuOpen} transparent animationType="fade" onRequestClose={() => setMenuOpen(false)}>
        <Pressable onPress={() => setMenuOpen(false)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,.55)', justifyContent: 'flex-end' }}>
          <Pressable onPress={() => undefined} style={{ backgroundColor: theme.colors.surface, padding: theme.spacing.xl, borderTopLeftRadius: theme.radius.xl, borderTopRightRadius: theme.radius.xl }}>
            <View style={{ alignItems: 'center', marginBottom: theme.spacing.lg }}><View style={{ width: 42, height: 4, borderRadius: 4, backgroundColor: theme.colors.border }} /><AppText variant="title" style={{ marginTop: theme.spacing.lg }}>اختر العهد</AppText></View>
            {([['OT', 'العهد القديم', '39 سفرًا'], ['NT', 'العهد الجديد', '27 سفرًا']] as const).map(([value, name, count]) => <Pressable key={value} onPress={() => { setTestament(value); setMenuOpen(false); }} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: theme.spacing.lg, borderBottomWidth: 1, borderBottomColor: theme.colors.border }}><Ionicons name={testament === value ? 'radio-button-on' : 'radio-button-off'} size={24} color={testament === value ? theme.colors.primary : theme.colors.textTertiary} /><View style={{ flex: 1, marginRight: theme.spacing.md }}><AppText variant="body" style={{ fontFamily: 'Cairo-SemiBold' }}>{name}</AppText><AppText variant="caption" color="secondary">{count}</AppText></View></Pressable>)}
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}
