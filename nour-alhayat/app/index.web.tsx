import { Link } from 'expo-router';
import { Pressable, ScrollView, View } from 'react-native';
import { AppText } from '@/components/ui/AppText';

const cards = [
  { href: '/(tabs)/bible', icon: '✝', title: 'الكتاب المقدس', subtitle: 'العهد القديم والعهد الجديد', color: '#3f8f8a' },
  { href: '/(tabs)/agpeya', icon: '☼', title: 'الأجبية', subtitle: 'صلوات الساعات أوفلاين', color: '#b88746' },
  { href: '/(tabs)/hymns', icon: '♫', title: 'الترانيم', subtitle: 'استماع وحفظ وتشغيل', color: '#d64d63' },
  { href: '/(tabs)/mixer', icon: '●', title: 'الميكسر', subtitle: 'تحكم صوتي احترافي', color: '#7964c4' },
];

export default function WebHome() {
  return <ScrollView contentContainerStyle={{ flexGrow: 1, padding: 24, maxWidth: 1100, width: '100%', alignSelf: 'center' }}><View style={{ alignItems: 'center', paddingVertical: 32 }}><View style={{ width: 76, height: 76, borderRadius: 24, backgroundColor: '#3f8f8a', alignItems: 'center', justifyContent: 'center', marginBottom: 16 }}><AppText style={{ color: '#fff', fontSize: 38 }}>✝</AppText></View><AppText style={{ color: '#fff', fontSize: 32, fontFamily: 'Cairo-Bold' }}>نور الحياة</AppText><AppText style={{ color: '#9eabb6', fontSize: 15, marginTop: 6 }}>الكتاب المقدس • الأجبية • الترانيم</AppText></View><View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', justifyContent: 'center', gap: 16 }}>{cards.map((card) => <Link key={card.href} href={card.href as any} asChild><Pressable style={{ width: 230, minHeight: 170, padding: 20, borderRadius: 22, backgroundColor: '#17232d', borderWidth: 1, borderColor: '#263743' }}><View style={{ width: 48, height: 48, borderRadius: 16, backgroundColor: card.color, alignItems: 'center', justifyContent: 'center', marginBottom: 18 }}><AppText style={{ color: '#fff', fontSize: 25 }}>{card.icon}</AppText></View><AppText style={{ color: '#fff', fontSize: 20, fontFamily: 'Cairo-Bold' }}>{card.title}</AppText><AppText style={{ color: '#9eabb6', fontSize: 13, marginTop: 7 }}>{card.subtitle}</AppText></Pressable></Link>)}</View><View style={{ alignItems: 'center', paddingVertical: 32 }}><AppText style={{ color: '#71808c', fontSize: 13 }}>تعمل نسخة الويب كتطبيق PWA ويمكن تثبيتها على الهاتف</AppText></View></ScrollView>;
}
