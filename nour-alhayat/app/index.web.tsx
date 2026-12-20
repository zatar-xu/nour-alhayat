import { Redirect } from 'expo-router';

// Use the same tab shell and home screen as the installed application.
export default function WebIndex() {
  return <Redirect href="/(tabs)" />;
}
