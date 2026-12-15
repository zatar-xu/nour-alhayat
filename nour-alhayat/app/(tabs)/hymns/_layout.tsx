import { Stack } from 'expo-router';

export default function HymnsLayout() {
  return (
    <Stack screenOptions={{ headerShown: false, animation: 'slide_from_left' }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="[videoId]" />
      <Stack.Screen name="library" />
    </Stack>
  );
}
