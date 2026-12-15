import { useEffect, useState } from 'react';
import { LayoutChangeEvent, Pressable, View } from 'react-native';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { AppText } from '@/components/ui/AppText';
import { IconButton } from '@/components/ui/IconButton';
import { useTheme } from '@/providers/ThemeProvider';

type Props = {
  source: string | null;
  title: string;
  subtitle?: string;
  onClose: () => void;
  onEnded?: () => void;
};

function formatTime(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
}

export function AudioPlayerBar({ source, title, subtitle, onClose, onEnded }: Props) {
  const { theme } = useTheme();
  const player = useAudioPlayer(source);
  const status = useAudioPlayerStatus(player);
  const [rate, setRate] = useState(1);
  const [trackWidth, setTrackWidth] = useState(0);

  useEffect(() => {
    if (!source) return;
    void setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: true,
      interruptionMode: 'doNotMix',
    });
    player.setActiveForLockScreen(true, { title, albumTitle: subtitle });
    player.play();
    return () => player.clearLockScreenControls();
  }, [player, source, subtitle, title]);

  useEffect(() => {
    if (status.didJustFinish) onEnded?.();
  }, [onEnded, status.didJustFinish]);

  if (!source) return null;

  const progress = status.duration > 0 ? Math.min(1, status.currentTime / status.duration) : 0;
  const cycleRate = () => {
    const rates = [1, 1.25, 1.5, 2, 0.75];
    const next = rates[(rates.indexOf(rate) + 1) % rates.length];
    setRate(next);
    player.setPlaybackRate(next);
  };
  const seekFromPress = (locationX: number) => {
    if (trackWidth <= 0 || status.duration <= 0) return;
    const nextTime = Math.max(0, Math.min(status.duration, (locationX / trackWidth) * status.duration));
    void player.seekTo(nextTime);
  };
  const handleTrackLayout = (event: LayoutChangeEvent) => setTrackWidth(event.nativeEvent.layout.width);

  return (
    <View style={{ position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: theme.colors.surfaceElevated, borderTopLeftRadius: theme.radius.xl, borderTopRightRadius: theme.radius.xl, padding: theme.spacing.lg, ...theme.shadows.strong }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: theme.spacing.md }}>
        <View style={{ flex: 1 }}>
          <AppText variant="body" style={{ fontFamily: 'Cairo-SemiBold' }}>{title}</AppText>
          {subtitle && <AppText variant="caption" color="secondary">{subtitle}</AppText>}
        </View>
        <IconButton name="close" onPress={() => { player.pause(); player.clearLockScreenControls(); onClose(); }} />
      </View>

      <Pressable
        accessibilityRole="adjustable"
        accessibilityLabel="شريط تقدم الصوت"
        onLayout={handleTrackLayout}
        onPress={(event) => seekFromPress(event.nativeEvent.locationX)}
        style={{ height: 6, flexDirection: 'row-reverse', backgroundColor: theme.colors.border, borderRadius: theme.radius.full, marginBottom: theme.spacing.sm }}
      >
        <View style={{ height: 6, width: `${progress * 100}%`, backgroundColor: theme.colors.primary, borderRadius: theme.radius.full }} />
      </Pressable>

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: theme.spacing.md }}>
        <AppText variant="caption" color="tertiary">{formatTime(status.currentTime)}</AppText>
        <AppText variant="caption" color="tertiary">{formatTime(status.duration)}</AppText>
      </View>

      <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-around', alignItems: 'center' }}>
        <IconButton name="play-back" onPress={() => void player.seekTo(Math.max(0, status.currentTime - 10))} />
        <IconButton name={status.playing ? 'pause' : 'play'} size={36} onPress={() => status.playing ? player.pause() : player.play()} />
        <IconButton name="play-forward" onPress={() => void player.seekTo(Math.min(status.duration, status.currentTime + 10))} />
        <Pressable accessibilityRole="button" accessibilityLabel="تغيير سرعة التشغيل" onPress={cycleRate} style={{ padding: theme.spacing.sm }}>
          <AppText variant="caption" style={{ fontFamily: 'Cairo-SemiBold' }}>{rate}x</AppText>
        </Pressable>
      </View>
    </View>
  );
}
