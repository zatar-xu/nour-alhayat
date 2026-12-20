import { useEffect, useRef, useState } from 'react';
import { LayoutChangeEvent, Pressable, View } from 'react-native';
import TrackPlayer, { Event, RepeatMode } from '@nour/rntp-player';
import { AppText } from '@/components/ui/AppText';
import { IconButton } from '@/components/ui/IconButton';
import { useTheme } from '@/providers/ThemeProvider';

type Props = { source: string | null; title: string; subtitle?: string; onClose: () => void; onEnded?: () => void; onNext?: () => void; onPrevious?: () => void; hasNext?: boolean; hasPrevious?: boolean };
const formatTime = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
let initialized = false;
function ensurePlayer() { if (!initialized) { TrackPlayer.setupPlayer({}); initialized = true; } }

export function AudioPlayerBar({ source, title, subtitle, onClose, onEnded, onNext, onPrevious, hasNext = false, hasPrevious = false }: Props) {
  const { theme } = useTheme();
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState({ position: 0, duration: 0 });
  const [rate, setRate] = useState(1);
  const [repeat, setRepeat] = useState(false);
  const [trackWidth, setTrackWidth] = useState(0);
  const sourceRef = useRef(source);

  useEffect(() => {
    if (!source) return;
    sourceRef.current = source;
    ensurePlayer();
    TrackPlayer.setMediaItem({ mediaId: source, url: source, title, artist: subtitle ?? 'نور الحياة' });
    TrackPlayer.play();
    const timer = setInterval(() => { setPlaying(TrackPlayer.isPlaying()); setProgress(TrackPlayer.getProgress()); }, 250);
    const ended = TrackPlayer.addEventListener(Event.PlaybackStateChanged, (state: any) => {
      if (state.state === 'ended' || state.state === 'error') { if (repeat) { TrackPlayer.seekTo(0); TrackPlayer.play(); } else onEnded?.(); }
    });
    return () => { clearInterval(timer); ended.remove(); };
  }, [source, title, subtitle, onEnded, repeat]);

  if (!source) return null;
  const ratio = progress.duration > 0 ? Math.min(1, progress.position / progress.duration) : 0;
  const cycleRate = () => { const rates = [1, 1.25, 1.5, 2, 0.75]; const next = rates[(rates.indexOf(rate) + 1) % rates.length]; setRate(next); TrackPlayer.setPlaybackSpeed(next); };
  const seekFromPress = (locationX: number) => { if (trackWidth > 0 && progress.duration > 0) TrackPlayer.seekTo(Math.max(0, Math.min(progress.duration, (locationX / trackWidth) * progress.duration))); };
  const handleTrackLayout = (event: LayoutChangeEvent) => setTrackWidth(event.nativeEvent.layout.width);
  const close = () => { TrackPlayer.pause(); TrackPlayer.clear(); onClose(); };
  const toggleRepeat = () => { const next = !repeat; setRepeat(next); TrackPlayer.setRepeatMode(next ? RepeatMode.One : RepeatMode.Off); };

  return <View style={{ position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: theme.colors.surfaceElevated, borderTopLeftRadius: theme.radius.xl, borderTopRightRadius: theme.radius.xl, padding: theme.spacing.lg, ...theme.shadows.strong }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: theme.spacing.md }}><View style={{ flex: 1 }}><AppText variant="body" style={{ fontFamily: 'Cairo-SemiBold' }}>{title}</AppText>{subtitle && <AppText variant="caption" color="secondary">{subtitle}</AppText>}</View><IconButton name="close" accessibilityLabel="إغلاق مشغل الصوت" onPress={close} /></View>
    <Pressable accessibilityRole="adjustable" accessibilityLabel="شريط تقدم الصوت" onLayout={handleTrackLayout} onPress={(event) => seekFromPress(event.nativeEvent.locationX)} style={{ height: 6, flexDirection: 'row-reverse', backgroundColor: theme.colors.border, borderRadius: theme.radius.full, marginBottom: theme.spacing.sm }}><View style={{ height: 6, width: `${ratio * 100}%`, backgroundColor: theme.colors.primary, borderRadius: theme.radius.full }} /></Pressable>
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: theme.spacing.md }}><AppText variant="caption" color="tertiary">{formatTime(progress.position)}</AppText><AppText variant="caption" color="tertiary">{formatTime(progress.duration)}</AppText></View>
    <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-around', alignItems: 'center' }}>
      <IconButton name="play-skip-back" disabled={!hasPrevious} onPress={() => onPrevious?.()} /><IconButton name="play-back" onPress={() => TrackPlayer.seekBy(-10)} /><IconButton name={playing ? 'pause' : 'play'} size={36} onPress={() => playing ? TrackPlayer.pause() : TrackPlayer.play()} /><IconButton name="play-forward" onPress={() => TrackPlayer.seekBy(10)} /><IconButton name="play-skip-forward" disabled={!hasNext} onPress={() => onNext?.()} /><IconButton name="repeat" color={repeat ? theme.colors.primary : theme.colors.textPrimary} onPress={toggleRepeat} /><Pressable accessibilityRole="button" accessibilityLabel="سرعة التشغيل" onPress={cycleRate} style={{ padding: theme.spacing.sm }}><AppText variant="caption" style={{ fontFamily: 'Cairo-SemiBold' }}>{rate}x</AppText></Pressable>
    </View>
  </View>;
}
