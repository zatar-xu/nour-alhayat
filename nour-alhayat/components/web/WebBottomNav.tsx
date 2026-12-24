import { Pressable, View } from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from '@/components/ui/AppText';

const items = [
  ['/', 'الرئيسية', 'home-outline'],
  ['/bible', 'الكتاب', 'book-outline'],
  ['/agpeya', 'الأجبية', 'flame-outline'],
  ['/hymns', 'الترانيم', 'musical-notes-outline'],
  ['/mixer', 'الميكسر', 'mic-outline'],
] as const;

export default function WebBottomNav() {
  const router = useRouter(); const pathname = usePathname();
  return <View style={{ position: 'fixed' as never, left: 0, right: 0, bottom: 0, zIndex: 50, flexDirection: 'row-reverse', justifyContent: 'space-around', paddingVertical: 8, paddingBottom: 10, backgroundColor: '#111827', borderTopWidth: 1, borderTopColor: '#334155' }}>{items.map(([route, label, icon]) => { const active = route === '/' ? pathname === '/' : pathname.startsWith(route); return <Pressable key={route} accessibilityRole="button" accessibilityLabel={label} onPress={() => router.push(route as never)} style={{ minWidth: 58, alignItems: 'center', gap: 2 }}><Ionicons name={icon} size={20} color={active ? '#4FD1C5' : '#94A3B8'} /><AppText variant="caption" style={{ color: active ? '#4FD1C5' : '#94A3B8', fontSize: 10 }}>{label}</AppText></Pressable>; })}</View>;
}
