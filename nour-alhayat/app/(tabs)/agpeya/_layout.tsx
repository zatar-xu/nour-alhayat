import { Stack } from 'expo-router';

export default function AgpeyaLayout() {
  return (
    <Stack screenOptions={{ headerShown: false, animation: 'slide_from_left' }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="[hour]" />
    </Stack>
  );
}
