import React from 'react';
import { Pressable, Text, View } from 'react-native';

type Props = { children: React.ReactNode };
type State = { error: Error | null };

export class AppErrorBoundary extends React.Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[MyBible startup/render error]', error, info.componentStack);
  }

  private retry = () => {
    this.setState({ error: null });
  };

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <View style={{ flex: 1, backgroundColor: '#0F0E0C', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <Text style={{ color: '#F5F1E8', fontSize: 22, fontWeight: '700', textAlign: 'center' }}>نور الحياة</Text>
        <Text style={{ color: '#B8B2A7', fontSize: 15, marginTop: 12, textAlign: 'center' }}>حدث خطأ أثناء فتح الشاشة</Text>
        <Pressable onPress={this.retry} style={{ marginTop: 20, paddingHorizontal: 22, paddingVertical: 12, borderRadius: 10, backgroundColor: '#2C5F5D' }}>
          <Text style={{ color: '#FFFFFF', fontSize: 15, fontWeight: '600' }}>إعادة المحاولة</Text>
        </Pressable>
      </View>
    );
  }
}
