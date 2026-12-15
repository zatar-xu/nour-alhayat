import { Stack } from 'expo-router';

export default function BibleLayout() {
  return (
    <Stack screenOptions={{ headerShown: false, animation: 'slide_from_left' }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="[bookId]" />
      <Stack.Screen name="[bookId]/[chapter]" />
    </Stack>
  );
}
