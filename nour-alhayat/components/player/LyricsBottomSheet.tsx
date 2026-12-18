import { PropsWithChildren } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { AppText } from '@/components/ui/AppText';

type Props = PropsWithChildren<{
  visible: boolean;
  title: string;
  onClose: () => void;
  height?: number;
}>;

/** A compact, draggable lyrics surface inspired by modern music players. */
export function LyricsBottomSheet({ visible, title, onClose, height = 360, children }: Props) {
  const offset = useSharedValue(0);
  const pan = Gesture.Pan()
    .onUpdate((event) => {
      offset.value = Math.max(0, Math.min(height, event.translationY));
    })
    .onEnd(() => {
      if (offset.value > height * 0.35) {
        offset.value = withSpring(height);
        runOnJS(onClose)();
      } else {
        offset.value = withSpring(0);
      }
    });
  const animatedStyle = useAnimatedStyle(() => ({ transform: [{ translateY: offset.value }] }));

  if (!visible) return null;
  return (
    <GestureDetector gesture={pan}>
      <Animated.View style={[styles.sheet, { height }, animatedStyle]}>
        <View style={styles.handle} />
        <View style={styles.header}>
          <AppText variant="title" style={styles.title}>{title}</AppText>
          <Pressable accessibilityRole="button" accessibilityLabel="إغلاق الكلمات" onPress={onClose} hitSlop={12}>
            <AppText style={styles.close}>إغلاق</AppText>
          </Pressable>
        </View>
        {children}
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, zIndex: 20, backgroundColor: '#171513', borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 16, paddingTop: 10 },
  handle: { alignSelf: 'center', width: 44, height: 4, borderRadius: 2, backgroundColor: '#6F6A62', marginBottom: 12 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  title: { color: '#F2EDE3' },
  close: { color: '#9DC3BD', fontFamily: 'Cairo-SemiBold' },
});
