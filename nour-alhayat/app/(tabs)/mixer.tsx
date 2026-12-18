import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import TrackPlayer, { RepeatMode } from '@rntp/player';
import { AppText } from '@/components/ui/AppText';
import { useTheme } from '@/providers/ThemeProvider';
import { getHymnEffectsState, setHymnEffectsState, type HymnEffectsState } from '@/services/hymns/effectsPlayer';

const clamp = (value: number) => Math.max(0, Math.min(1, value));
const formatTime = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
const VOLUME_KEY = '@nour/music-mixer-volume';
const SPEED_KEY = '@nour/music-mixer-speed';
const SCENES_KEY = '@nour/music-mixer-scenes';

type SliderProps = { value: number; onChange: (value: number) => void; width?: number };
function Slider({ value, onChange, width = 220 }: SliderProps) {
  const { theme } = useTheme();
  return <Pressable accessibilityRole="adjustable" onPress={(event) => onChange(clamp(event.nativeEvent.locationX / width))} style={{ height: 24, width, justifyContent: 'center', backgroundColor: theme.colors.surfaceElevated, borderRadius: 12, overflow: 'hidden' }}>
    <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${value * 100}%`, backgroundColor: theme.colors.primary }} />
    <View style={{ alignSelf: 'flex-end', width: 12, height: 24, borderRadius: 6, backgroundColor: '#FFF', margin: 2 }} />
  </Pressable>;
}

function ActionButton({ icon, label, onPress, active = false }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; active?: boolean }) {
  const { theme } = useTheme();
  return <Pressable accessibilityRole="button" onPress={onPress} style={{ minWidth: 70, alignItems: 'center', gap: 5, paddingVertical: 8, paddingHorizontal: 6, borderRadius: 12, backgroundColor: active ? theme.colors.primary : theme.colors.surfaceElevated }}><Ionicons name={icon} size={20} color={active ? theme.colors.surface : theme.colors.textPrimary} /><AppText variant="caption" style={{ color: active ? theme.colors.surface : theme.colors.textSecondary }}>{label}</AppText></Pressable>;
}

export default function MixerScreen() {
  const { theme } = useTheme();
  const { width } = useWindowDimensions();
  const [volume, setVolume] = useState(0.85);
  const [speed, setSpeed] = useState(1);
  const [playing, setPlaying] = useState(false);
  const [repeat, setRepeat] = useState(false);
  const [progress, setProgress] = useState({ position: 0, duration: 0 });
  const [trackTitle, setTrackTitle] = useState('لا توجد ترنيمة مشغلة');
  const [cached, setCached] = useState(false);
  const [fx, setFx] = useState<HymnEffectsState>(getHymnEffectsState());
  const [scenes, setScenes] = useState<Record<string, { volume: number; speed: number }>>({});
  const compact = width < 520;

  useEffect(() => {
    try { TrackPlayer.setupPlayer({}); } catch { /* setup is idempotent in native builds */ }
    void Promise.all([AsyncStorage.getItem(VOLUME_KEY), AsyncStorage.getItem(SPEED_KEY), AsyncStorage.getItem(SCENES_KEY)]).then(([savedVolume, savedSpeed, savedScenes]) => {
      const nextVolume = savedVolume ? clamp(Number(savedVolume)) : 0.85;
      const nextSpeed = savedSpeed ? Math.max(0.5, Math.min(2, Number(savedSpeed))) : 1;
      if (Number.isFinite(nextVolume)) { setVolume(nextVolume); try { TrackPlayer.setVolume(nextVolume); } catch {} }
      if (Number.isFinite(nextSpeed)) { setSpeed(nextSpeed); try { TrackPlayer.setPlaybackSpeed(nextSpeed); } catch {} }
      if (savedScenes) { try { setScenes(JSON.parse(savedScenes) as Record<string, { volume: number; speed: number }>); } catch {} }
    });
    const timer = setInterval(() => {
      try {
        setPlaying(TrackPlayer.isPlaying());
        setProgress(TrackPlayer.getProgress());
        const item = TrackPlayer.getActiveMediaItem();
        setTrackTitle(item?.title ?? 'لا توجد ترنيمة مشغلة');
        setCached(Boolean(item?.url && typeof item.url === 'string' && item.url.startsWith('file://')));
      } catch { /* player may not have a track yet */ }
    }, 250);
    return () => clearInterval(timer);
  }, []);

  const updateVolume = (value: number) => { const next = clamp(value); setVolume(next); void AsyncStorage.setItem(VOLUME_KEY, String(next)); try { TrackPlayer.setVolume(next); } catch { /* no active player */ } };
  const updateSpeed = (value: number) => { const next = 0.5 + value * 1.5; setSpeed(next); void AsyncStorage.setItem(SPEED_KEY, String(next)); try { TrackPlayer.setPlaybackSpeed(next); } catch { /* no active player */ } };
  const togglePlay = () => { try { if (playing) TrackPlayer.pause(); else TrackPlayer.play(); setPlaying(!playing); } catch { /* no active player */ } };
  const seek = (seconds: number) => { try { TrackPlayer.seekBy(seconds); } catch { /* no active player */ } };
  const toggleRepeat = () => { const next = !repeat; setRepeat(next); try { TrackPlayer.setRepeatMode(next ? RepeatMode.One : RepeatMode.Off); } catch { /* no active player */ } };
  const saveScene = async (name: string) => { const next = { ...scenes, [name]: { volume, speed } }; setScenes(next); await AsyncStorage.setItem(SCENES_KEY, JSON.stringify(next)); };
  const recallScene = (name: string) => { const scene = scenes[name]; if (!scene) return; updateVolume(scene.volume); setSpeed(scene.speed); void AsyncStorage.setItem(SPEED_KEY, String(scene.speed)); try { TrackPlayer.setPlaybackSpeed(scene.speed); } catch {} };
  const updateFx = (patch: Partial<HymnEffectsState>) => setFx(setHymnEffectsState(patch));
  const updateEqBand = (index: number, value: number) => { const eq = [...fx.eq] as HymnEffectsState['eq']; eq[index] = value; updateFx({ eq }); };
  const preset = (nextVolume: number, nextSpeed: number) => { updateVolume(nextVolume); setSpeed(nextSpeed); void AsyncStorage.setItem(SPEED_KEY, String(nextSpeed)); try { TrackPlayer.setPlaybackSpeed(nextSpeed); } catch { /* no active player */ } };

  const channel = (label: string, value: number, color: string, onChange: (value: number) => void, suffix: string) => <View key={label} style={{ width: compact ? 112 : 132, padding: 12, borderRadius: 18, backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: color, alignItems: 'center' }}><View style={{ height: 8, width: 8, borderRadius: 4, backgroundColor: color, marginBottom: 8 }} /><AppText variant="caption" style={{ fontFamily: 'Cairo-SemiBold' }}>{label}</AppText><View style={{ height: 80, width: 8, marginVertical: 12, borderRadius: 4, backgroundColor: theme.colors.surfaceElevated, justifyContent: 'flex-end' }}><View style={{ height: `${value * 100}%`, width: 8, borderRadius: 4, backgroundColor: color }} /></View><AppText variant="caption" color="secondary">{suffix}</AppText><Pressable accessibilityRole="adjustable" onPress={(event) => onChange(clamp(1 - event.nativeEvent.locationY / 80))} style={{ position: 'absolute', top: 54, height: 80, width: 60 }} /></View>;

  return <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }}><ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 120 }}>
    <View style={{ flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between' }}><View><AppText variant="display">MUSIC MIXER</AppText><AppText variant="caption" color="secondary">PLAYBACK CONSOLE • MASTER • MONITOR</AppText></View><View style={{ width: 54, height: 54, borderRadius: 27, backgroundColor: theme.colors.primary, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="musical-notes" size={25} color="#FFF" /></View></View>
    <View style={{ marginTop: 16, padding: 16, borderRadius: 20, backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.primary }}><View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center' }}><View style={{ flex: 1, alignItems: 'flex-end' }}><AppText variant="body" style={{ fontFamily: 'Cairo-SemiBold' }}>{trackTitle}</AppText><AppText variant="caption" color="secondary">{cached ? 'محفوظ أوفلاين' : 'بث مباشر / جاري التخزين'} • {formatTime(progress.position)} / {formatTime(progress.duration)}</AppText></View><Ionicons name={cached ? 'cloud-done' : 'radio'} size={24} color={cached ? '#36C275' : theme.colors.primary} /></View><View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 10, marginTop: 16 }}><AppText variant="caption">MASTER</AppText><Slider value={volume} onChange={updateVolume} width={210} /><AppText variant="caption" color="tertiary">{Math.round(volume * 100)}%</AppText></View></View>
    <View style={{ marginTop: 22, marginBottom: 10, flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center' }}><AppText variant="title">قنوات التحكم</AppText><AppText variant="caption" color="tertiary">{compact ? 'MOBILE DESK' : 'TABLET DESK'}</AppText></View><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexDirection: 'row-reverse', gap: 10 }}>{channel('MUSIC BUS', volume, '#FF6B5E', updateVolume, `${Math.round(volume * 100)}%`)}{channel('MASTER', volume, '#F0B35A', updateVolume, `${Math.round(volume * 100)}%`)}{channel('SPEED', (speed - 0.5) / 1.5, '#57B9E8', updateSpeed, `${speed.toFixed(2)}x`)}{channel('MONITOR', playing ? 1 : 0, '#6FD08C', () => togglePlay(), playing ? 'PLAY' : 'PAUSE')}</ScrollView>
    <View style={{ marginTop: 22, padding: 14, borderRadius: 18, backgroundColor: theme.colors.surface }}><AppText variant="caption" color="secondary">سرعة التشغيل الفعلية</AppText><View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 12, marginTop: 10 }}><Slider value={(speed - 0.5) / 1.5} onChange={updateSpeed} width={250} /><AppText variant="body">{speed.toFixed(2)}x</AppText></View></View>
    <View style={{ marginTop: 22, marginBottom: 10, flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center' }}><AppText variant="title">FX RACK / DSP</AppText><AppText variant="caption" color="tertiary">EQ • DYN • TIME</AppText></View><View style={{ padding: 14, borderRadius: 18, backgroundColor: theme.colors.surface, gap: 14 }}><View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 10 }}><AppText variant="caption" style={{ width: 82 }}>REVERB</AppText><Slider value={fx.reverb} onChange={(value) => updateFx({ reverb: value })} width={compact ? 170 : 240} /><AppText variant="caption" color="tertiary">{Math.round(fx.reverb * 100)}%</AppText></View><View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 10 }}><AppText variant="caption" style={{ width: 82 }}>ECHO</AppText><Slider value={fx.delay} onChange={(value) => updateFx({ delay: value })} width={compact ? 170 : 240} /><AppText variant="caption" color="tertiary">{Math.round(fx.delay * 100)}%</AppText></View><View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 10 }}><AppText variant="caption" style={{ width: 82 }}>COMP</AppText><Slider value={fx.compressor} onChange={(value) => updateFx({ compressor: value })} width={compact ? 170 : 240} /><AppText variant="caption" color="tertiary">{Math.round(fx.compressor * 100)}%</AppText></View><AppText variant="caption" color="secondary">4-BAND PARAMETRIC EQ</AppText><View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', gap: 8 }}>{fx.eq.map((value, index) => <View key={index} style={{ flex: 1, alignItems: 'center' }}><AppText variant="caption">{['100', '500', '2K', '8K'][index]}</AppText><Slider value={(value + 20) / 40} onChange={(next) => updateEqBand(index, next * 40 - 20)} width={compact ? 62 : 88} /><AppText variant="caption" color="tertiary">{Math.round(value)}dB</AppText></View>)}</View></View>
    <View style={{ marginTop: 22, marginBottom: 10, flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center' }}><AppText variant="title">وحدة النقل</AppText><AppText variant="caption" color="tertiary">TRANSPORT / CUE</AppText></View><View style={{ flexDirection: 'row-reverse', justifyContent: 'space-around', backgroundColor: theme.colors.surface, borderRadius: 18, padding: 12 }}><ActionButton icon="play-skip-back" label="السابق" onPress={() => { try { TrackPlayer.skipToPrevious(); } catch {} }} /><ActionButton icon="play-back" label="−10 ث" onPress={() => seek(-10)} /><ActionButton icon={playing ? 'pause' : 'play'} label={playing ? 'إيقاف' : 'تشغيل'} onPress={togglePlay} active={playing} /><ActionButton icon="play-forward" label="+10 ث" onPress={() => seek(10)} /><ActionButton icon="play-skip-forward" label="التالي" onPress={() => { try { TrackPlayer.skipToNext(); } catch {} }} /><ActionButton icon="repeat" label="تكرار" onPress={toggleRepeat} active={repeat} /></View>
    <View style={{ marginTop: 22, marginBottom: 10, flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center' }}><AppText variant="title">SCENES / PRESETS</AppText><AppText variant="caption" color="tertiary">TOTAL RECALL</AppText></View><View style={{ flexDirection: 'row-reverse', gap: 8, flexWrap: 'wrap' }}>{[['ترنيم', 0.9, 1], ['هادئ', 0.65, 0.75], ['محايد', 0.85, 1]].map(([label, nextVolume, nextSpeed]) => <Pressable key={String(label)} onPress={() => preset(nextVolume as number, nextSpeed as number)} style={{ flex: 1, minWidth: 100, padding: 14, borderRadius: 14, backgroundColor: theme.colors.surface, alignItems: 'center' }}><AppText variant="caption">{label}</AppText><AppText variant="caption" color="tertiary">{nextSpeed}x • {Math.round((nextVolume as number) * 100)}%</AppText></Pressable>)}{['A', 'B', 'C'].map((name) => <Pressable key={name} onLongPress={() => { void saveScene(name); }} onPress={() => recallScene(name)} style={{ minWidth: 58, padding: 14, borderRadius: 14, backgroundColor: scenes[name] ? theme.colors.primary : theme.colors.surface, alignItems: 'center' }}><AppText variant="caption" style={{ color: scenes[name] ? theme.colors.surface : theme.colors.textPrimary }}>SCENE {name}</AppText><AppText variant="caption" color="tertiary">{scenes[name] ? `${scenes[name].speed}x` : 'hold save'}</AppText></Pressable>)}</View>
    <AppText variant="caption" color="tertiary" style={{ marginTop: 18, textAlign: 'center' }}>هذه وحدة تحكم حقيقية: البث والخلفية عبر @rntp/player، وملفات الكاش عبر محرك DSP Native مع EQ وCompressor وReverb وEcho وLimiter. لا تطلب صلاحية ميكروفون.</AppText>
  </ScrollView></SafeAreaView>;
}
