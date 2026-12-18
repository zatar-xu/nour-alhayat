import { Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/providers/ThemeProvider';
import { Ionicons } from '@expo/vector-icons';

export default function TabsLayout() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <Tabs screenOptions={{
      headerShown: false,
      tabBarStyle: {
        backgroundColor: theme.colors.surface,
        borderTopColor: theme.colors.border,
        borderTopWidth: 0.5,
        height: 64 + insets.bottom,
        paddingBottom: insets.bottom,
        paddingTop: 8,
      },
      tabBarActiveTintColor: theme.colors.primary,
      tabBarInactiveTintColor: theme.colors.textTertiary,
      tabBarLabelStyle: { fontFamily: 'Cairo-SemiBold', fontSize: 11 },
    }}>
      <Tabs.Screen name="index" options={{ title: 'الرئيسية', tabBarIcon: ({ color, size, focused }) => <Ionicons name={focused ? 'home' : 'home-outline'} color={color as string} size={size} /> }} />
      <Tabs.Screen name="bible" options={{ title: 'الكتاب المقدس', tabBarIcon: ({ color, size, focused }) => <Ionicons name={focused ? 'book' : 'book-outline'} color={color as string} size={size} /> }} />
      <Tabs.Screen name="agpeya" options={{ title: 'الأجبية', tabBarIcon: ({ color, size, focused }) => <Ionicons name={focused ? 'flame' : 'flame-outline'} color={color as string} size={size} /> }} />
      <Tabs.Screen name="hymns" options={{ title: 'الترانيم', tabBarIcon: ({ color, size, focused }) => <Ionicons name={focused ? 'musical-notes' : 'musical-notes-outline'} color={color as string} size={size} /> }} />
      <Tabs.Screen name="settings" options={{ href: null }} />
      <Tabs.Screen name="mixer" options={{ title: 'الميكسر', tabBarIcon: ({ color, size, focused }) => <Ionicons name={focused ? 'mic' : 'mic-outline'} color={color as string} size={size} /> }} />
    </Tabs>
  );
}
