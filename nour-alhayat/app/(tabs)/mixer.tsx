import { useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, Share, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { runOnJS } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import TrackPlayer, { RepeatMode } from '@nour/rntp-player';
import { AppText } from '@/components/ui/AppText';
import { useTheme } from '@/providers/ThemeProvider';
import { getHymnEffectsState, setHymnEffectsState, type HymnEffectsState } from '@/services/hymns/effectsPlayer';
import { getLibrary } from '@/services/storage/hymnsLibrary';
import { loadDeck, pauseRemix, playRemix, setCrossfader, setDeckEffect, setDeckFx, setDeckPitch, setDeckVolume, stopRemix } from '@/services/hymns/remixEngine';
import { exportRemix } from '@/services/hymns/remixExport';
import { applyMixerState, getDefaultMixerState, getMixerMeter, getMixerState, startMixer, stopMixer, type MixerMeter, type MixerState } from '@/services/mixer/engine';
import { loadPersistedMixerState, savePersistedMixerState } from '@/services/mixer/persistence';
import { getAutoMixerSession } from '@/services/mixer/autoMixer';
import type { ProfessionalMixerSession } from '@/services/mixer/professionalEngine';
import { ensureFactoryPresets, saveMixerPreset } from '@/services/mixer/presets';
import { exportMixerPreset } from '@/services/mixer/presetTransfer';
import { evaluateAutomation, loadAutomation, saveAutomation, type AutomationLane } from '@/services/mixer/automation';
import AutomationPanel from '@/components/mixer/AutomationPanel';
import ProStudioPanel from '@/components/mixer/ProStudioPanel';
import SidecarUniversalMixer from '@/components/mixer/SidecarUniversalMixer';
import { getProStudioPreset, type ProStudioPreset } from '@/services/mixer/proStudioPresets';
import type { DownloadedHymn } from '@/types/hymn';

const clamp = (value: number) => Math.max(0, Math.min(1, value));
const formatTime = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
const formatMetric = (value: number | null | undefined, digits = 1) => typeof value === 'number' && Number.isFinite(value) ? value.toFixed(digits) : '--';
const VOLUME_KEY = '@nour/music-mixer-volume';
const SPEED_KEY = '@nour/music-mixer-speed';
const SCENES_KEY = '@nour/music-mixer-scenes';

type SliderProps = { value: number; onChange: (value: number) => void; width?: number };
type DeckId = 'A' | 'B';
type MixerScene = {
  volume: number;
  speed: number;
  liveMixer: MixerState;
  fx: HymnEffectsState;
  eq31: number[];
  eqFilterTypes: number[];
  noiseGate: typeof defaultNoiseGate;
  expander: typeof defaultExpander;
  dynamicEq: typeof defaultDynamicEq;
  multibandCompressor: typeof defaultMultibandCompressor;
  deEsser: typeof defaultDeEsser;
  transientShaper: typeof defaultTransientShaper;
  restoration: typeof defaultRestoration;
  humRemoval: typeof defaultHumRemoval;
  voiceProcessing: typeof defaultVoiceProcessing;
  sidechain: typeof defaultSidechain;
  advancedProcessing: typeof defaultAdvancedProcessing;
  mastering: typeof defaultMastering;
  auxSend: number;
  auxReturn: number;
  stereoWidth: number;
  studioReverbMode: number;
};
const defaultNoiseGate = { enabled: false, thresholdDb: -50, attackMs: 5, holdMs: 40, releaseMs: 120, rangeDb: -60 };
const defaultExpander = { enabled: false, thresholdDb: -45, ratio: 2, attackMs: 5, releaseMs: 120, rangeDb: -24 };
const defaultDynamicEq = { enabled: false, frequencyHz: 3000, q: 1, thresholdDb: -24, maxReductionDb: 12, attackMs: 5, releaseMs: 120 };
const defaultMultibandCompressor = { enabled: false, lowCrossoverHz: 160, highCrossoverHz: 4000, thresholdDb: [-18, -18, -18] as [number, number, number], ratio: [2, 2, 2] as [number, number, number], attackMs: 10, releaseMs: 120, makeupGainDb: 0 };
const defaultDeEsser = { enabled: false, frequencyHz: 6500, q: 2, thresholdDb: -24, reductionDb: 12, attackMs: 1, releaseMs: 80 };
const defaultTransientShaper = { enabled: false, attack: 0.35, sustain: 0, attackMs: 1, releaseMs: 80 };
const defaultRestoration = { noiseReduction: false, deClick: false, deClip: false, noiseThresholdDb: -48, reductionDb: 18, clickThreshold: 0.92, clipCeiling: 0.98 };
const defaultHumRemoval = { enabled: false, frequencyHz: 50, q: 8 };
const defaultVoiceProcessing = { enabled: false, formantShiftSemitones: 0, presence: 0, deReverb: false, deReverbAmount: 0.35 };
const defaultSidechain = { enabled: false, thresholdDb: -24, ratio: 4, attackMs: 5, releaseMs: 120, rangeDb: -24 };
const defaultAdvancedProcessing = { agcEnabled: false, agcTargetDb: -18, agcMaxGainDb: 12, agcAttackMs: 20, agcReleaseMs: 250, upwardEnabled: false, upwardThresholdDb: -36, upwardRatio: 2, upwardMaxGainDb: 12, saturationEnabled: false, saturationMode: 1, saturationDrive: 1.5, saturationMix: 0.25 };
const defaultMastering = { ceilingDb: -1, releaseMs: 100, bypass: false };
const EQ_FREQUENCIES = Array.from({ length: 31 }, (_, index) => Math.round(20 * Math.pow(1000, index / 30)));

const EQ_FILTER_TYPES: Array<[number, string]> = [[0, 'BELL'], [1, 'LOW SHELF'], [2, 'HIGH SHELF'], [3, 'HPF'], [4, 'LPF'], [5, 'NOTCH'], [6, 'BAND PASS']];

function EqCurve({ values, filterTypes, onChange, onFilterType }: { values: number[]; filterTypes: number[]; onChange: (index: number, gain: number) => void; onFilterType: (index: number, filterType: number) => void }) {
  const { theme } = useTheme();
  const [zoom, setZoom] = useState(1);
  const [selectedBand, setSelectedBand] = useState(15);
  const width = Math.max(560, Math.round(560 * zoom));
  const height = 190;
  const updateFromPoint = (x: number, y: number) => {
    const index = Math.max(0, Math.min(30, Math.round((x / width) * 30)));
    const gain = Math.max(-24, Math.min(24, 24 - (y / height) * 48));
    setSelectedBand(index);
    onChange(index, gain);
  };
  const gesture = Gesture.Pan().onBegin((event) => { runOnJS(updateFromPoint)(event.x, event.y); }).onUpdate((event) => { runOnJS(updateFromPoint)(event.x, event.y); });
  return <View style={{ gap: 8 }}><View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center' }}><AppText variant="caption" color="secondary">31-BAND PARAMETRIC EQ • DRAG POINTS</AppText><View style={{ flexDirection: 'row-reverse', gap: 6 }}><Pressable accessibilityRole="button" accessibilityLabel="تكبير منحنى EQ" onPress={() => setZoom((value) => Math.min(2, value + 0.25))}><AppText variant="caption">＋</AppText></Pressable><Pressable accessibilityRole="button" accessibilityLabel="تصغير منحنى EQ" onPress={() => setZoom((value) => Math.max(1, value - 0.25))}><AppText variant="caption">－</AppText></Pressable></View></View><ScrollView horizontal showsHorizontalScrollIndicator contentContainerStyle={{ paddingBottom: 4 }}><GestureDetector gesture={gesture}><View style={{ width, height, backgroundColor: '#0B0E13', borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: '#334155' }}>{[-24, -12, 0, 12, 24].map((db) => <View key={db} pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: `${((24 - db) / 48) * 100}%`, borderTopWidth: db === 0 ? 2 : 1, borderColor: db === 0 ? '#64748B' : '#1E293B' }} />)}{values.map((gain, index) => <Pressable key={index} accessibilityRole="button" accessibilityLabel={`EQ band ${index + 1}`} onPress={() => setSelectedBand(index)} style={{ position: 'absolute', left: `${(index / 30) * 100}%`, top: `${((24 - gain) / 48) * 100}%`, width: index === selectedBand ? 14 : 8, height: index === selectedBand ? 14 : 8, marginLeft: index === selectedBand ? -7 : -4, marginTop: index === selectedBand ? -7 : -4, borderRadius: 8, backgroundColor: gain === 0 ? '#38BDF8' : '#FBBF24', borderWidth: 1, borderColor: theme.colors.surface }} />)}</View></GestureDetector></ScrollView><View style={{ padding: 10, borderRadius: 12, backgroundColor: '#111827', borderWidth: 1, borderColor: '#334155', gap: 8 }}><View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between' }}><AppText variant="caption" style={{ color: '#FBBF24' }}>BAND {selectedBand + 1} • {EQ_FREQUENCIES[selectedBand]} Hz</AppText><AppText variant="caption" color="tertiary">{values[selectedBand].toFixed(1)} dB • Q 0.707</AppText></View><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexDirection: 'row-reverse', gap: 6 }}>{EQ_FILTER_TYPES.map(([type, label]) => <Pressable key={type} accessibilityRole="button" accessibilityState={{ selected: (filterTypes[selectedBand] ?? 0) === type }} onPress={() => onFilterType(selectedBand, type)} style={{ paddingHorizontal: 10, minHeight: 34, borderRadius: 8, justifyContent: 'center', backgroundColor: (filterTypes[selectedBand] ?? 0) === type ? '#D7A84E' : '#202938' }}><AppText variant="caption" style={{ color: (filterTypes[selectedBand] ?? 0) === type ? '#111827' : '#C7D2E0', fontSize: 10 }}>{label}</AppText></Pressable>)}</ScrollView></View></View>;
}
type MixerWorkspace = 'sidecar' | 'studio' | 'console' | 'effects' | 'mastering' | 'analyzer' | 'routing' | 'transport';

const WORKSPACE_ORDER: MixerWorkspace[] = ['sidecar', 'studio', 'console', 'effects', 'mastering', 'analyzer', 'routing', 'transport'];
const WORKSPACE_META: Record<MixerWorkspace, { title: string; subtitle: string; icon: keyof typeof Ionicons.glyphMap; accent: string }> = {
  sidecar: { title: 'UNIVERSAL MIXER', subtitle: 'Sidecar-style console • layers • inspector • routing', icon: 'grid-outline', accent: '#72AAFF' },
  studio: { title: 'PRO STUDIO', subtitle: 'Presets • Scenes • Processing modes', icon: 'radio-outline', accent: '#A78BFA' },
  console: { title: 'MIXING CONSOLE', subtitle: 'Channels • Faders • Metering • A/B decks', icon: 'albums-outline', accent: '#D7A84E' },
  effects: { title: 'EFFECTS & DYNAMICS', subtitle: 'EQ • Gate • Compression • Restoration', icon: 'options-outline', accent: '#38BDF8' },
  mastering: { title: 'MASTERING', subtitle: 'Limiter • LUFS • True peak • Output safety', icon: 'stats-chart-outline', accent: '#FBBF24' },
  analyzer: { title: 'AUDIO ANALYZER', subtitle: 'FFT spectrum • Waveform • Stereo image', icon: 'pulse-outline', accent: '#22D3EE' },
  routing: { title: 'ROUTING GRAPH', subtitle: 'Sends • Returns • Aux bus • Master path', icon: 'git-network-outline', accent: '#34D399' },
  transport: { title: 'TRANSPORT & CUE', subtitle: 'Playback • Speed • Seek • Queue control', icon: 'play-circle-outline', accent: '#FB7185' },
};

function WorkspaceHeader({ active, onPrevious, onNext }: { active: MixerWorkspace; onPrevious: () => void; onNext: () => void }) {
  const { theme } = useTheme();
  const meta = WORKSPACE_META[active];
  return <View style={{ marginTop: 12, marginBottom: 14, padding: 16, borderRadius: 20, backgroundColor: '#0D1117', borderWidth: 1, borderColor: meta.accent, shadowColor: meta.accent, shadowOpacity: 0.18, shadowRadius: 14 }}>
    <View style={{ flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
      <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 10, flex: 1 }}><View style={{ width: 42, height: 42, borderRadius: 12, backgroundColor: `${meta.accent}22`, borderWidth: 1, borderColor: `${meta.accent}88`, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={meta.icon} size={21} color={meta.accent} /></View><View style={{ flex: 1, alignItems: 'flex-end' }}><AppText variant="title" style={{ color: meta.accent, letterSpacing: 0.6 }}>{meta.title}</AppText><AppText variant="caption" color="secondary">{meta.subtitle}</AppText></View></View>
      <View style={{ alignItems: 'flex-end', gap: 5 }}><View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 5 }}><View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: '#39D98A' }} /><AppText variant="caption" style={{ color: '#72E6AA', fontSize: 10 }}>NATIVE DSP ONLINE</AppText></View><AppText variant="caption" color="tertiary" style={{ fontSize: 10 }}>PAGE {WORKSPACE_ORDER.indexOf(active) + 1}/{WORKSPACE_ORDER.length}</AppText></View>
    </View>
    <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#202936' }}><Pressable accessibilityRole="button" accessibilityLabel="مساحة العمل السابقة" onPress={onPrevious} style={{ minWidth: 92, minHeight: 40, borderRadius: 10, borderWidth: 1, borderColor: '#334155', alignItems: 'center', justifyContent: 'center' }}><AppText variant="caption" style={{ color: theme.colors.textSecondary }}>‹ السابقة</AppText></Pressable><View style={{ flexDirection: 'row-reverse', gap: 5 }}>{WORKSPACE_ORDER.map((key) => <View key={key} style={{ width: key === active ? 22 : 6, height: 6, borderRadius: 4, backgroundColor: key === active ? meta.accent : '#334155' }} />)}</View><Pressable accessibilityRole="button" accessibilityLabel="مساحة العمل التالية" onPress={onNext} style={{ minWidth: 92, minHeight: 40, borderRadius: 10, backgroundColor: meta.accent, alignItems: 'center', justifyContent: 'center' }}><AppText variant="caption" style={{ color: '#071018' }}>التالية ›</AppText></Pressable></View>
  </View>;
}

function RoutingGraph() {
  const nodes = [{ id: 'input', label: 'INPUT', x: 8, y: 28, color: '#38BDF8' }, { id: 'aux', label: 'AUX FX', x: 35, y: 8, color: '#A78BFA' }, { id: 'bus', label: 'SUBGROUP', x: 35, y: 58, color: '#34D399' }, { id: 'master', label: 'MASTER', x: 70, y: 30, color: '#FBBF24' }];
  const [positions, setPositions] = useState(nodes.map(({ x, y }) => ({ x, y })));
  return <View style={{ marginTop: 14, height: 210, borderRadius: 16, backgroundColor: '#0A0F15', borderWidth: 1, borderColor: '#263443', overflow: 'hidden' }}><AppText variant="caption" style={{ position: 'absolute', top: 10, right: 12, zIndex: 3, color: '#8FA3B8' }}>LIVE SIGNAL FLOW • DRAG NODES</AppText>{[[0, 1], [0, 2], [1, 3], [2, 3]].map(([from, to]) => { const a = positions[from]; const b = positions[to]; const dx = (b.x - a.x) * 3.2; const dy = (b.y - a.y) * 1.55; const length = Math.sqrt(dx * dx + dy * dy); const angle = Math.atan2(dy, dx) * 180 / Math.PI; return <View key={`${from}-${to}`} pointerEvents="none" style={{ position: 'absolute', left: `${a.x}%`, top: `${a.y}%`, width: length, height: 2, backgroundColor: '#536579', transform: [{ rotate: `${angle}deg` }] }} />; })}{nodes.map((node, index) => { const drag = Gesture.Pan().onUpdate((event) => runOnJS(setPositions)((current) => current.map((point, i) => i === index ? { x: Math.max(4, Math.min(82, node.x + event.translationX / 3.2)), y: Math.max(16, Math.min(80, node.y + event.translationY / 1.55)) } : point))); return <GestureDetector key={node.id} gesture={drag}><View style={{ position: 'absolute', left: `${positions[index].x}%`, top: `${positions[index].y}%`, minWidth: 82, paddingVertical: 10, paddingHorizontal: 8, borderRadius: 10, backgroundColor: '#17202B', borderWidth: 1, borderColor: node.color, alignItems: 'center' }}><View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: node.color, marginBottom: 5 }} /><AppText variant="caption" style={{ color: node.color, fontSize: 10 }}>{node.label}</AppText></View></GestureDetector>; })}</View>;
}

function WorkspaceTabs({ active, onSelect }: { active: MixerWorkspace; onSelect: (workspace: MixerWorkspace) => void }) {
  const { theme } = useTheme();
  const tabs: Array<[MixerWorkspace, string, keyof typeof Ionicons.glyphMap]> = [
    ['sidecar', 'Universal', 'grid-outline'],
    ['studio', 'Pro Studio', 'radio-outline'],
    ['console', 'Console', 'albums-outline'],
    ['effects', 'FX Rack', 'options-outline'],
    ['mastering', 'Mastering', 'stats-chart-outline'],
    ['analyzer', 'Analyzer', 'pulse-outline'],
    ['routing', 'Routing', 'git-network-outline'],
    ['transport', 'Transport', 'play-circle-outline'],
  ];
  return <View accessibilityRole="tablist" style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8, paddingVertical: 4 }}>
    {tabs.map(([key, label, icon]) => <Pressable key={key} accessibilityRole="tab" accessibilityState={{ selected: active === key }} accessibilityLabel={`فتح مساحة ${label}`} onPress={() => onSelect(key)} style={{ minHeight: 44, minWidth: 86, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: active === key ? theme.colors.primary : theme.colors.border, backgroundColor: active === key ? theme.colors.primary : theme.colors.surface, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
      <Ionicons name={icon} size={16} color={active === key ? theme.colors.surface : theme.colors.textSecondary} />
      <AppText variant="caption" style={{ color: active === key ? theme.colors.surface : theme.colors.textSecondary }}>{label}</AppText>
    </Pressable>)}
  </View>;
}

function Slider({ value, onChange, width = 220, label = 'مستوى التحكم' }: SliderProps & { label?: string }) {
  const { theme } = useTheme();
  const gesture = Gesture.Pan().onBegin((event) => { runOnJS(onChange)(clamp(event.x / width)); }).onUpdate((event) => { runOnJS(onChange)(clamp(event.x / width)); });
  return <GestureDetector gesture={gesture}><Pressable accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100), text: `${Math.round(value * 100)}%` }} hitSlop={8} onPress={(event) => onChange(clamp(event.nativeEvent.locationX / width))} style={{ minHeight: 44, height: 44, width, justifyContent: 'center', backgroundColor: theme.colors.surfaceElevated, borderRadius: 12, overflow: 'hidden' }}>
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${value * 100}%`, backgroundColor: theme.colors.primary }} />
    <View pointerEvents="none" style={{ alignSelf: 'flex-end', width: 16, height: 32, borderRadius: 8, backgroundColor: '#FFF', margin: 6 }} />
  </Pressable></GestureDetector>;
}

function ActionButton({ icon, label, onPress, active = false }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; active?: boolean }) {
  const { theme } = useTheme();
  return <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={6} onPress={onPress} style={{ minWidth: 70, minHeight: 52, alignItems: 'center', gap: 5, paddingVertical: 8, paddingHorizontal: 6, borderRadius: 12, backgroundColor: active ? theme.colors.primary : theme.colors.surfaceElevated }}><Ionicons name={icon} size={20} color={active ? theme.colors.surface : theme.colors.textPrimary} /><AppText variant="caption" style={{ color: active ? theme.colors.surface : theme.colors.textSecondary }}>{label}</AppText></Pressable>;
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
  const [eq31, setEq31] = useState<number[]>(() => Array(31).fill(0));
  const [eqFilterTypes, setEqFilterTypes] = useState<number[]>(() => Array(31).fill(0));
  const [library, setLibrary] = useState<DownloadedHymn[]>([]);
  const [deckA, setDeckA] = useState<DownloadedHymn | null>(null);
  const [deckB, setDeckB] = useState<DownloadedHymn | null>(null);
  const [deckPicker, setDeckPicker] = useState<DeckId | null>(null);
  const [deckLoading, setDeckLoading] = useState<DeckId | null>(null);
  const [crossfade, setCrossfade] = useState(0.5);
  const [deckVolumes, setDeckVolumes] = useState({ A: 0.85, B: 0.85 });
  const [deckPitches, setDeckPitches] = useState({ A: 0, B: 0 });
  const [remixPlaying, setRemixPlaying] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [nativeExporting, setNativeExporting] = useState(false);
  const [realtimeNative, setRealtimeNative] = useState(false);
  const [presetCount, setPresetCount] = useState(0);
  const [automationOn, setAutomationOn] = useState(false);
  const [noiseGate, setNoiseGate] = useState(defaultNoiseGate);
  const [expander, setExpander] = useState(defaultExpander);
  const [dynamicEq, setDynamicEq] = useState(defaultDynamicEq);
  const [multibandCompressor, setMultibandCompressor] = useState(defaultMultibandCompressor);
  const [deEsser, setDeEsser] = useState(defaultDeEsser);
  const [transientShaper, setTransientShaper] = useState(defaultTransientShaper);
  const [restoration, setRestoration] = useState(defaultRestoration);
  const [humRemoval, setHumRemoval] = useState(defaultHumRemoval);
  const [voiceProcessing, setVoiceProcessing] = useState(defaultVoiceProcessing);
  const [sidechain, setSidechain] = useState(defaultSidechain);
  const [mastering, setMastering] = useState(defaultMastering);
  const [advancedProcessing, setAdvancedProcessing] = useState(defaultAdvancedProcessing);
  const [workspace, setWorkspace] = useState<MixerWorkspace>('sidecar');
  const [selectedChannel, setSelectedChannel] = useState(0);
  const [proPresetId, setProPresetId] = useState('vocal');
  const [studioReverbMode, setStudioReverbMode] = useState(0);
  const [proModules, setProModules] = useState({ voice: true, restoration: true, saturation: false, analyzer: true });
  const scrollRef = useRef<any>(null);
  const sectionOffsets = useRef<Partial<Record<MixerWorkspace, number>>>({});
  const focusWorkspace = (next: MixerWorkspace) => {
    setWorkspace(next);
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  };
  const cycleWorkspace = (direction: -1 | 1) => {
    const index = WORKSPACE_ORDER.indexOf(workspace);
    focusWorkspace(WORKSPACE_ORDER[(index + direction + WORKSPACE_ORDER.length) % WORKSPACE_ORDER.length]);
  };
  const rememberSection = (key: MixerWorkspace) => (event: { nativeEvent: { layout: { y: number } } }) => { sectionOffsets.current[key] = event.nativeEvent.layout.y; };
  const applyProStudioPreset = (preset: ProStudioPreset) => {
    setProPresetId(preset.id);
    setStudioReverbMode(preset.id === 'cathedral' ? 1 : preset.id === 'monastery' ? 3 : preset.id === 'concert' ? 2 : preset.id === 'choir' ? 1 : 0);
    setFx((current) => ({ ...current, reverb: preset.reverb, delay: preset.delay, compressor: preset.compressor }));
    setStereoWidth(preset.stereoWidth / 2);
    setVoiceProcessing((current) => ({ ...current, enabled: proModules.voice, presence: preset.presence, deReverb: preset.deReverb, deReverbAmount: preset.deReverbAmount }));
    setRestoration((current) => ({ ...current, noiseReduction: proModules.restoration && preset.noiseReduction }));
    setAdvancedProcessing((current) => ({ ...current, saturationEnabled: proModules.saturation && preset.saturation > 0, saturationMix: preset.saturation }));
    patchLiveMixer({ echo: preset.reverb, delay: preset.delay });
  };
  const toggleProModule = (module: keyof typeof proModules) => {
    setProModules((current) => ({ ...current, [module]: !current[module] }));
    if (module === 'voice') setVoiceProcessing((current) => ({ ...current, enabled: !proModules.voice }));
    if (module === 'restoration') setRestoration((current) => ({ ...current, noiseReduction: !proModules.restoration }));
    if (module === 'saturation') setAdvancedProcessing((current) => ({ ...current, saturationEnabled: !proModules.saturation }));
  };
  const [automationLane, setAutomationLane] = useState<AutomationLane>({ parameter: 'master', enabled: true, points: [{ timeMs: 0, value: 0.7 }, { timeMs: 5000, value: 1 }, { timeMs: 10000, value: 0.7 }] });
  const [exportProgress, setExportProgress] = useState(0);
  const [scenes, setScenes] = useState<Record<string, MixerScene>>({});
  const [liveMixer, setLiveMixer] = useState<MixerState>(getDefaultMixerState());
  const [liveMeter, setLiveMeter] = useState<MixerMeter>(getMixerMeter());
  const [spectrum, setSpectrum] = useState<number[]>([]);
  const [masterMetrics, setMasterMetrics] = useState<{rmsDb: number; samplePeakDb: number; truePeakApproxDb: number; momentaryLufs: number; integratedLufs: number; shortTermLufs: number; loudnessRange: number; midRms: number; sideRms: number; clipping: boolean; stereoCorrelation: number} | null>(null);
  const [performanceMetrics, setPerformanceMetrics] = useState<{lastProcessMs: number; maxProcessMs: number; blockBudgetMs: number; bufferUnderruns: number; estimatedMemoryBytes: number; realtimeSafe: boolean} | null>(null);
  const [waveform, setWaveform] = useState<number[]>([]);
  const [vectorscope, setVectorscope] = useState<Array<[number, number]>>([]);
  const [spectrogram, setSpectrogram] = useState<number[][]>([]);
  const [auxSend, setAuxSend] = useState(0.25);
  const [auxReturn, setAuxReturn] = useState(0.65);
  const [stereoWidth, setStereoWidth] = useState(0.5);
  const professionalSession = useRef<ProfessionalMixerSession | null>(null);
  const lastProfessionalSignature = useRef('');
  // TrackPlayer serializes volume changes through the Media3 controller. A
  // pan gesture can emit hundreds of updates; enqueueing all of them was the
  // direct cause of the Android crash when the MASTER fader was moved.
  const pendingVolume = useRef<number | null>(null);
  const volumeFlushTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const volumePersistTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const compact = width < 520;

  useEffect(() => {
    // Reuse the app-wide session that also processes RNTP PCM. Disposing a
    // screen-local session here would silently disable mixer routing after
    // leaving and reopening the mixer screen.
    professionalSession.current = getAutoMixerSession();
    try { TrackPlayer.setupPlayer({ android: { wakeMode: 'local', taskRemovedBehavior: 'continue' } }); } catch { /* setup is idempotent in native builds */ }
    void Promise.all([AsyncStorage.getItem(VOLUME_KEY), AsyncStorage.getItem(SPEED_KEY), AsyncStorage.getItem(SCENES_KEY)]).then(([savedVolume, savedSpeed, savedScenes]) => {
      const nextVolume = savedVolume ? clamp(Number(savedVolume)) : 0.85;
      const nextSpeed = savedSpeed ? Math.max(0.5, Math.min(2, Number(savedSpeed))) : 1;
      if (Number.isFinite(nextVolume)) { setVolume(nextVolume); try { TrackPlayer.setVolume(nextVolume); } catch {} }
      if (Number.isFinite(nextSpeed)) { setSpeed(nextSpeed); try { TrackPlayer.setPlaybackSpeed(nextSpeed); } catch {} }
      if (savedScenes) { try { setScenes(JSON.parse(savedScenes) as Record<string, MixerScene>); } catch {} }
    });
    // One canonical library record now represents the paired audio/video
    // cache. Accept both old audio records and the new video records.
    void getLibrary().then(async (items) => {
      const playable = await Promise.all(items.map(async (item) => {
        if (item.type !== 'video') return item;
        const audioUri = `${FileSystem.documentDirectory}hymns-audio/${item.videoId}.mp3`;
        const info = await FileSystem.getInfoAsync(audioUri);
        return info.exists ? { ...item, localUri: audioUri, type: 'audio' as const } : item;
      }));
      setLibrary(playable);
    });
    void ensureFactoryPresets().then((items) => setPresetCount(items.length));
    void loadAutomation().then((lanes) => {
      const master = lanes.find((lane) => lane.parameter === 'master');
      if (master) { setAutomationLane(master); setAutomationOn(Boolean(master.enabled)); }
    });
    void loadPersistedMixerState(getDefaultMixerState()).then((saved) => { applyMixerState(saved); setLiveMixer(saved); });
    const timer = setInterval(() => {
      try {
        setPlaying(TrackPlayer.isPlaying());
        setProgress(TrackPlayer.getProgress());
        const item = TrackPlayer.getActiveMediaItem();
        setTrackTitle(item?.title ?? 'لا توجد ترنيمة مشغلة');
        setCached(Boolean(item?.url && typeof item.url === 'string' && item.url.startsWith('file://')));
        setLiveMeter(getMixerMeter());
        setSpectrum(professionalSession.current?.spectrum(32) ?? []);
        setMasterMetrics(professionalSession.current?.masteringMetrics() ?? null);
        setPerformanceMetrics(professionalSession.current?.performanceMetrics() ?? null);
        setSpectrogram(professionalSession.current?.spectrogram(16) ?? []);
        setWaveform(professionalSession.current?.waveform(64) ?? []);
        setVectorscope(professionalSession.current?.vectorscope(32) ?? []);
        setLiveMixer(getMixerState());
      } catch { /* player may not have a track yet */ }
    }, 250);
    return () => {
      clearInterval(timer);
      if (volumeFlushTimer.current) clearTimeout(volumeFlushTimer.current);
      if (volumePersistTimer.current) clearTimeout(volumePersistTimer.current);
      volumeFlushTimer.current = null;
      volumePersistTimer.current = null;
      professionalSession.current = null;
    };
  }, []);

  useEffect(() => {
    const signature = JSON.stringify([liveMixer.master, liveMixer.echo, liveMixer.delay, liveMixer.bass, liveMixer.mid, liveMixer.treble, fx.reverb, fx.compressor, fx.eq, eq31, eqFilterTypes, noiseGate, expander, dynamicEq, multibandCompressor, deEsser, transientShaper, restoration, humRemoval, voiceProcessing, sidechain, advancedProcessing, mastering, auxSend, auxReturn, stereoWidth, studioReverbMode]);
    if (signature === lastProfessionalSignature.current) return;
    // Native JUCE setters rebuild filters and routing state. Sending one native
    // call per gesture frame made a slider flood the bridge and could terminate
    // Android while the audio callback was processing the previous update.
    // Coalesce all controls into one transaction after the gesture settles.
    const timer = setTimeout(() => {
      lastProfessionalSignature.current = signature;
      const session = professionalSession.current;
      if (!session) return;
      try {
        session.beginParameterBatch();
        session.apply(liveMixer, fx, studioReverbMode);
        session.setNoiseGate(noiseGate);
        session.setExpander(expander);
        session.setDynamicEq(dynamicEq);
        session.setMultibandCompressor(multibandCompressor);
        session.setDeEsser(deEsser);
        session.setTransientShaper(transientShaper);
        session.setRestoration(restoration);
        session.setHumRemoval(humRemoval.enabled, humRemoval.frequencyHz, humRemoval.q);
        session.setVoiceProcessing(voiceProcessing);
        session.setSidechain(sidechain);
        const fxGain = Math.max(0, Math.min(4, auxReturn * 2));
        const sendGain = Math.max(0, Math.min(4, auxSend * 2));
        session.setRoutingGraph(`input,subgroup,1,1;subgroup,master,1,0;input,fx,${sendGain},1;fx,master,${fxGain},0`);
        session.setAdvancedProcessing(advancedProcessing);
        session.setMastering(mastering.ceilingDb, mastering.releaseMs, mastering.bypass);
        session.setEqBandsAdvanced(eq31.map((gain, index) => ({ frequencyHz: EQ_FREQUENCIES[index], gainDb: gain, q: 0.707, enabled: gain !== 0 || (eqFilterTypes[index] ?? 0) !== 0, filterType: eqFilterTypes[index] ?? 0 })));
        session.setRouting(-60 + auxSend * 60, (auxReturn - 0.5) * 24, stereoWidth * 2);
        session.setRoutingAdvanced(0, -60 + auxSend * 60, (auxReturn - 0.5) * 24, auxSend);
        session.endParameterBatch();
      } catch {
        try { session.endParameterBatch(); } catch { /* session may have gone away */ }
        // A native session can disappear during Android audio-route changes;
        // keep the JS screen alive and let the next state transaction retry.
        lastProfessionalSignature.current = '';
      }
    }, 120);
    return () => clearTimeout(timer);
  }, [liveMixer, fx, eq31, eqFilterTypes, noiseGate, expander, dynamicEq, multibandCompressor, deEsser, transientShaper, restoration, humRemoval, voiceProcessing, sidechain, advancedProcessing, mastering, auxSend, auxReturn, stereoWidth, studioReverbMode]);

  useEffect(() => {
    const timer = setTimeout(() => { void savePersistedMixerState(liveMixer); }, 180);
    return () => clearTimeout(timer);
  }, [liveMixer]);

  useEffect(() => {
    void saveAutomation([{ ...automationLane, enabled: automationOn }]);
    professionalSession.current?.setAutomationLane(automationLane.parameter, automationLane.points, automationOn, 10000);
  }, [automationLane, automationOn]);

  useEffect(() => {
    if (!automationOn) return;
    const startedAt = Date.now();
    const timer = setInterval(() => {
      const value = evaluateAutomation(automationLane, (Date.now() - startedAt) % 10000, 0.85);
      setVolume(value);
      try { TrackPlayer.setVolume(value); } catch {}
    }, 100);
    return () => clearInterval(timer);
  }, [automationOn, automationLane]);

  const patchLiveMixer = (patch: Partial<MixerState>) => setLiveMixer(applyMixerState(patch));
  const armLiveMixer = async () => { try { await startMixer(); setLiveMixer(getMixerState()); setLiveMeter(getMixerMeter()); } catch (error) { Alert.alert('تعذر تشغيل الميكسر', error instanceof Error ? error.message : 'تعذر الوصول إلى مدخل الصوت'); } };
  const disarmLiveMixer = async () => { try { await stopMixer(); setLiveMeter(getMixerMeter()); } catch (error) { Alert.alert('تعذر إيقاف التسجيل', error instanceof Error ? error.message : 'تعذر إنهاء جلسة الميكسر'); } };

  const updateVolume = (value: number) => {
    const next = clamp(value);
    setVolume(next);
    pendingVolume.current = next;
    if (!volumeFlushTimer.current) {
      volumeFlushTimer.current = setTimeout(() => {
        volumeFlushTimer.current = null;
        const current = pendingVolume.current;
        if (current == null) return;
        try { TrackPlayer.setVolume(current); } catch { /* player may not be initialized */ }
      }, 45);
    }
    if (volumePersistTimer.current) clearTimeout(volumePersistTimer.current);
    volumePersistTimer.current = setTimeout(() => {
      volumePersistTimer.current = null;
      void AsyncStorage.setItem(VOLUME_KEY, String(next));
    }, 300);
  };
  const updateSpeed = (value: number) => { const next = 0.5 + value * 1.5; setSpeed(next); void AsyncStorage.setItem(SPEED_KEY, String(next)); try { TrackPlayer.setPlaybackSpeed(next); } catch { /* no active player */ } };
  const togglePlay = () => { try { if (playing) TrackPlayer.pause(); else TrackPlayer.play(); setPlaying(!playing); } catch { /* no active player */ } };
  const seek = (seconds: number) => { try { TrackPlayer.seekBy(seconds); } catch { /* no active player */ } };
  const toggleRepeat = () => { const next = !repeat; setRepeat(next); try { TrackPlayer.setRepeatMode(next ? RepeatMode.One : RepeatMode.Off); } catch { /* no active player */ } };
  const saveScene = async (name: string) => { const next = { ...scenes, [name]: { volume, speed, liveMixer, fx, eq31: [...eq31], eqFilterTypes: [...eqFilterTypes], noiseGate, expander, dynamicEq, multibandCompressor, deEsser, transientShaper, restoration, humRemoval, voiceProcessing, sidechain, advancedProcessing, mastering, auxSend, auxReturn, stereoWidth, studioReverbMode } }; setScenes(next); await AsyncStorage.setItem(SCENES_KEY, JSON.stringify(next)); };
  const recallScene = (name: string) => { const scene = scenes[name]; if (!scene) return; updateVolume(scene.volume); setSpeed(scene.speed); setLiveMixer(applyMixerState(scene.liveMixer)); setFx({ ...scene.fx, eq: [...scene.fx.eq] as HymnEffectsState['eq'] }); setEq31([...scene.eq31]); setEqFilterTypes(Array.isArray(scene.eqFilterTypes) ? [...scene.eqFilterTypes] : Array(31).fill(0)); setNoiseGate(scene.noiseGate); setExpander(scene.expander); setDynamicEq(scene.dynamicEq); setMultibandCompressor(scene.multibandCompressor); setDeEsser(scene.deEsser); setTransientShaper(scene.transientShaper); setRestoration(scene.restoration); setHumRemoval(scene.humRemoval); setVoiceProcessing(scene.voiceProcessing); setSidechain(scene.sidechain); setAdvancedProcessing(scene.advancedProcessing); setMastering(scene.mastering); setAuxSend(scene.auxSend); setAuxReturn(scene.auxReturn); setStereoWidth(scene.stereoWidth); setStudioReverbMode(scene.studioReverbMode); void AsyncStorage.setItem(SPEED_KEY, String(scene.speed)); try { TrackPlayer.setPlaybackSpeed(scene.speed); } catch {} };
  // Alert supports only a few buttons on Android. The previous implementation
  // passed up to eight hymn titles as Alert buttons, so most choices were
  // silently unavailable and no Deck state was ever committed.
  const chooseDeck = (id: DeckId) => { if (!library.length) { Alert.alert('لا توجد ترانيم محفوظة', 'شغّل ترنيمة أولًا حتى يكتمل حفظ الصوت في الكاش.'); return; } setDeckPicker(id); };
  const selectDeck = async (item: DownloadedHymn) => {
    const id = deckPicker;
    if (!id || deckLoading) return;
    setDeckLoading(id);
    try {
      await loadDeck(id, item.localUri, item.title);
      if (id === 'A') setDeckA(item); else setDeckB(item);
      setDeckPicker(null);
    } catch (error) {
      Alert.alert('تعذر تجهيز Deck', error instanceof Error ? error.message : 'ملف الصوت غير صالح');
    } finally { setDeckLoading(null); }
  };
  const updateDeckVolume = (id: 'A' | 'B', value: number) => { setDeckVolumes((current) => ({ ...current, [id]: value })); setDeckVolume(id, value); };
  const updateCrossfade = (value: number) => { setCrossfade(value); setCrossfader(value); };
  const exportCurrentRemix = async () => { if (!deckA || !deckB || exporting) return; setExporting(true); setExportProgress(0); try { const uri = await exportRemix({ deckAUri: deckA.localUri, deckBUri: deckB.localUri, deckAVolume: deckVolumes.A, deckBVolume: deckVolumes.B, crossfader: crossfade }, setExportProgress); Alert.alert('تم تصدير الريمكس', uri, [{ text: 'مشاركة', onPress: () => { void Share.share({ url: uri, message: 'ريمكس من نور الحياة' }); } }, { text: 'إغلاق' }]); } catch (error) { Alert.alert('فشل التصدير', error instanceof Error ? error.message : 'تعذر إنشاء ملف الريمكس'); } finally { setExporting(false); } };
  const exportNativeDsp = async () => { if (!deckA || nativeExporting || !professionalSession.current || !FileSystem.documentDirectory) return; setNativeExporting(true); try { const output = `${FileSystem.documentDirectory}nour-dsp-${Date.now()}.wav`; const uri = professionalSession.current.renderFile(deckA.localUri, output); if (!uri) throw new Error('محرك JUCE غير متاح في هذا البناء'); Alert.alert('تم تصدير WAV عبر JUCE', uri, [{ text: 'مشاركة', onPress: () => { void Share.share({ url: uri, message: 'ملف معالج بمحرك JUCE' }); } }, { text: 'إغلاق' }]); } catch (error) { Alert.alert('فشل تصدير JUCE', error instanceof Error ? error.message : 'تعذر معالجة الملف'); } finally { setNativeExporting(false); } };
  const resolveRealtimeFile = async (): Promise<string | null> => {
    if (deckA?.localUri) return deckA.localUri;
    const item = TrackPlayer.getActiveMediaItem();
    const source = item?.url;
    if (!source || typeof source !== 'string') return null;
    if (source.startsWith('file://')) return source;
    if (!FileSystem.documentDirectory) return null;
    const directory = `${FileSystem.documentDirectory}juce-realtime-cache/`;
    await FileSystem.makeDirectoryAsync(directory, { intermediates: true });
    const key = encodeURIComponent(String(item?.mediaId ?? source)).replace(/%/g, '').slice(0, 80);
    const pathname = source.split('?')[0].toLowerCase();
    const candidateExtension = pathname.match(/\.(m4a|mp4|mp3|wav|aac|flac|ogg)$/)?.[1] ?? 'm4a';
    const target = `${directory}${key}.${candidateExtension}`;
    const info = await FileSystem.getInfoAsync(target);
    if (!info.exists) {
      const download = FileSystem.createDownloadResumable(source, target, {}, () => undefined);
      await download.downloadAsync();
    }
    return target;
  };
  const toggleRealtimeNative = async () => { if (!professionalSession.current) return; if (realtimeNative) { professionalSession.current.stopRealtime(); setRealtimeNative(false); return; } try { const source = await resolveRealtimeFile(); if (!source || !professionalSession.current.startRealtimeFile(source)) throw new Error('تعذر تحويل المصدر إلى ملف صوتي محلي قابل للمعالجة'); setRealtimeNative(true); } catch (error) { Alert.alert('تعذر التشغيل الأصلي', error instanceof Error ? error.message : 'تعذر تنزيل المصدر الصوتي'); } };
  const saveCurrentPreset = async () => { const record = await saveMixerPreset(`Preset ${presetCount + 1}`, liveMixer, undefined, { dsp: { fx, noiseGate, expander, dynamicEq, multibandCompressor, deEsser, transientShaper, restoration, humRemoval, voiceProcessing, advancedProcessing, mastering, eq31, eqFilterTypes }, routing: { auxSend, auxReturn, stereoWidth } }); setPresetCount((count) => count + 1); await Share.share({ message: exportMixerPreset(record, 'preset') }); };
  const toggleRemix = async () => { try { if (remixPlaying) { await pauseRemix(); setRemixPlaying(false); } else { await playRemix(); setRemixPlaying(true); } } catch (error) { Alert.alert('تعذر تشغيل الريمكس', error instanceof Error ? error.message : 'اختر Deck صالحاً من الكاش'); } };
  const updateFx = (patch: Partial<HymnEffectsState>) => { setFx(setHymnEffectsState(patch)); if (patch.delay !== undefined) patchLiveMixer({ echo: patch.delay }); };
  const updateDeckPitch = (id: DeckId, value: number) => { const semitones = Math.round(value * 24 - 12); setDeckPitches((current) => ({ ...current, [id]: semitones })); void setDeckPitch(id, semitones).catch((error) => Alert.alert('Pitch Shift غير متاح', error instanceof Error ? error.message : 'المؤثر غير متاح على هذا النظام')); };
  const activateDeckEffect = (id: DeckId, type: 'chorus' | 'flanger' | 'phaser' | 'distortion' | 'pitchShift' | 'noiseGate') => {
    const values: Record<string, number> = type === 'chorus' ? { rate: 1.2, depth: 0.35, mix: 0.22 } : type === 'flanger' ? { rate: 0.25, depth: 0.35, feedback: 0.15, mix: 0.18 } : type === 'phaser' ? { rate: 0.35, depth: 0.3, feedback: 0.1, mix: 0.18 } : type === 'distortion' ? { drive: 0.12, mix: 0.1 } : type === 'pitchShift' ? { semitones: 0 } : { threshold: -42, attack: 8, release: 120, range: 24 };
    void setDeckEffect(id, type, values).catch((error) => Alert.alert('تعذر تفعيل المؤثر', error instanceof Error ? error.message : 'المؤثر غير متاح'));
  };
  const updateEqBand = (index: number, value: number) => { const eq = [...fx.eq] as HymnEffectsState['eq']; eq[index] = value; updateFx({ eq }); const key: keyof MixerState | undefined = index === 0 ? 'bass' : index === 1 || index === 2 ? 'mid' : index === 3 ? 'treble' : undefined; if (key) patchLiveMixer({ [key]: value } as Partial<MixerState>); };
  const preset = (nextVolume: number, nextSpeed: number) => { updateVolume(nextVolume); setSpeed(nextSpeed); void AsyncStorage.setItem(SPEED_KEY, String(nextSpeed)); try { TrackPlayer.setPlaybackSpeed(nextSpeed); } catch { /* no active player */ } };

  const channel = (label: string, value: number, color: string, onChange: (value: number) => void, suffix: string) => <View key={label} style={{ width: compact ? 112 : 132, padding: 12, borderRadius: 18, backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: color, alignItems: 'center' }}><View style={{ height: 8, width: 8, borderRadius: 4, backgroundColor: color, marginBottom: 8 }} /><AppText variant="caption" style={{ fontFamily: 'Cairo-SemiBold' }}>{label}</AppText><View style={{ height: 80, width: 8, marginVertical: 12, borderRadius: 4, backgroundColor: theme.colors.surfaceElevated, justifyContent: 'flex-end' }}><View style={{ height: `${value * 100}%`, width: 8, borderRadius: 4, backgroundColor: color }} /></View><AppText variant="caption" color="secondary">{suffix}</AppText><Pressable accessibilityRole="adjustable" onPress={(event) => onChange(clamp(1 - event.nativeEvent.locationY / 80))} style={{ position: 'absolute', top: 54, height: 80, width: 60 }} /></View>;
;
  const rotaryKnob = (label: string, value: number, color: string, onChange: (value: number) => void) => {
    const initial = { current: value };
    const gesture = Gesture.Pan().onBegin(() => { initial.current = value; }).onUpdate((event) => { runOnJS(onChange)(clamp(initial.current - event.translationY / 140)); });
    return <GestureDetector gesture={gesture}><View accessibilityRole="adjustable" accessibilityLabel={label} style={{ alignItems: 'center', width: 42 }}>
      <View style={{ width: 34, height: 34, borderRadius: 17, borderWidth: 4, borderColor: '#3A414B', borderTopColor: color, borderRightColor: color, transform: [{ rotate: `${-135 + value * 270}deg` }] }}>
        <View style={{ position: 'absolute', top: 2, left: 13, width: 2, height: 10, backgroundColor: color }} />
      </View>
      <AppText variant="caption" style={{ fontSize: 8, color: '#A9AFB8' }}>{label}</AppText>
    </View></GestureDetector>;
  };

  const channelStrip = (index: number, color: string) => {
    const value = liveMixer.channelVolumes[index % liveMixer.channelVolumes.length] ?? 0;
    const pan = liveMixer.channelPans[index % liveMixer.channelPans.length] ?? 0;
    const muted = liveMixer.channelMutes[index % liveMixer.channelMutes.length] ?? false;
    const solo = liveMixer.channelSolos[index % liveMixer.channelSolos.length] ?? false;
    const setChannel = (patch: Partial<MixerState>) => patchLiveMixer(patch);
    const setChannelValue = (next: number) => { const values = [...liveMixer.channelVolumes]; values[index] = next; setChannel({ channelVolumes: values }); };
    const setChannelPan = (next: number) => { const values = [...liveMixer.channelPans]; values[index] = next * 2 - 1; setChannel({ channelPans: values }); };
    const toggleChannel = (key: 'channelMutes' | 'channelSolos') => { const values = [...liveMixer[key]]; values[index] = !values[index]; setChannel({ [key]: values } as Partial<MixerState>); };
    return <View key={index} onTouchStart={() => setSelectedChannel(index)} style={{ width: compact ? 88 : 104, minHeight: 382, paddingVertical: 10, paddingHorizontal: 7, borderRadius: 4, backgroundColor: selectedChannel === index ? '#2A3039' : '#20242B', borderWidth: selectedChannel === index ? 2 : 1, borderColor: selectedChannel === index ? '#FBBF24' : '#343A44', alignItems: 'center' }}>
      <View style={{ width: '100%', height: 24, borderRadius: 2, backgroundColor: '#101216', alignItems: 'center', justifyContent: 'center' }}><AppText variant="caption" style={{ color: '#D7DCE4', fontSize: 9, fontFamily: 'Cairo-SemiBold' }}>{`LINE ${String(index + 1).padStart(2, '0')}`}</AppText></View>
      <View style={{ flexDirection: 'row', gap: 3, marginTop: 8 }}>{rotaryKnob('GAIN', value, color, setChannelValue)}{rotaryKnob('PAN', (pan + 1) / 2, '#7E8794', setChannelPan)}</View>
      <View style={{ flexDirection: 'row', gap: 3, marginTop: 6 }}>{rotaryKnob('HI', (liveMixer.treble + 12) / 24, '#D7A84E', (v) => setChannel({ treble: v * 24 - 12 }))}{rotaryKnob('MID', (liveMixer.mid + 12) / 24, '#5C9BD5', (v) => setChannel({ mid: v * 24 - 12 }))}</View>
      <View style={{ flexDirection: 'column-reverse', alignItems: 'center', gap: 2, height: 108, marginTop: 10, paddingVertical: 4 }}>{Array.from({ length: 12 }, (_, meterIndex) => <View key={meterIndex} style={{ width: 9, height: 5, borderRadius: 1, backgroundColor: meterIndex / 12 < liveMeter.level ? (meterIndex > 9 ? '#E45B55' : meterIndex > 7 ? '#D7A84E' : '#39D98A') : '#303640' }} />)}</View>
      <Pressable accessibilityRole="adjustable" accessibilityLabel={`مستوى القناة ${index + 1}`} accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100), text: `${Math.round(value * 100)}%` }} onPress={(event) => setChannelValue(clamp(1 - event.nativeEvent.locationY / 142))} style={{ width: 42, height: 142, marginTop: 10, borderRadius: 4, backgroundColor: '#111318', borderWidth: 1, borderColor: '#3C434E', justifyContent: 'flex-end', alignItems: 'center' }}><View style={{ position: 'absolute', top: 5, bottom: 5, width: 1, backgroundColor: '#59616D' }} /><View style={{ width: 36, height: 14, borderRadius: 2, backgroundColor: muted ? '#59616D' : color, marginBottom: `${Math.max(0, (1 - value) * 122)}%` }} /></Pressable>
      <View style={{ flexDirection: 'row', gap: 4, marginTop: 8 }}><Pressable accessibilityRole="button" accessibilityLabel={`${muted ? 'إلغاء كتم' : 'كتم'} القناة ${index + 1}`} accessibilityState={{ selected: muted }} onPress={() => toggleChannel('channelMutes')}><AppText variant="caption" style={{ color: muted ? '#E45B55' : '#A9AFB8', fontSize: 8 }}>M</AppText></Pressable><Pressable accessibilityRole="button" accessibilityLabel={`${solo ? 'إلغاء عزل' : 'عزل'} القناة ${index + 1}`} accessibilityState={{ selected: solo }} onPress={() => toggleChannel('channelSolos')}><AppText variant="caption" style={{ color: solo ? '#D7A84E' : '#A9AFB8', fontSize: 8 }}>S</AppText></Pressable></View>
    </View>;
  };

  const deckCard = (id: DeckId, item: DownloadedHymn | null, color: string) => <View style={{ flex: 1, minWidth: compact ? 260 : 300, padding: 14, borderRadius: 18, backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: color }}><View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center' }}><AppText variant="caption" style={{ color, fontFamily: 'Cairo-SemiBold' }}>DECK {id}</AppText><Pressable accessibilityRole="button" accessibilityLabel={`اختيار ترنيمة للمسار ${id}`} onPress={() => chooseDeck(id)} style={{ paddingHorizontal: 10, paddingVertical: 7, borderRadius: 10, backgroundColor: theme.colors.surfaceElevated }}><AppText variant="caption">{item ? 'تغيير' : 'اختيار'}</AppText></Pressable></View><AppText variant="body" numberOfLines={1} style={{ marginTop: 12, fontFamily: 'Cairo-SemiBold' }}>{item?.title ?? 'لم يتم اختيار ترنيمة'}</AppText><View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 8, marginTop: 12 }}><AppText variant="caption">VOL</AppText><Slider value={deckVolumes[id]} onChange={(value) => updateDeckVolume(id, value)} width={compact ? 145 : 185} /><AppText variant="caption" color="tertiary">{Math.round(deckVolumes[id] * 100)}%</AppText></View><View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 8, marginTop: 8 }}><AppText variant="caption">PITCH</AppText><Slider label={`Pitch Shift للمسار ${id}`} value={(deckPitches[id] + 12) / 24} onChange={(value) => updateDeckPitch(id, value)} width={compact ? 145 : 185} /><AppText variant="caption" color="tertiary">{deckPitches[id] > 0 ? '+' : ''}{deckPitches[id]}st</AppText></View><View style={{ flexDirection: 'row-reverse', gap: 8, marginTop: 10 }}><Pressable accessibilityRole="button" accessibilityLabel={`تفعيل الصدى للمسار ${id}`} onPress={() => setDeckFx(id, { reverb: 0.35 })} style={{ flex: 1, padding: 8, borderRadius: 8, backgroundColor: theme.colors.surfaceElevated }}><AppText variant="caption" align="center">REVERB</AppText></Pressable><Pressable accessibilityRole="button" accessibilityLabel={`تفعيل التأخير للمسار ${id}`} onPress={() => setDeckFx(id, { delay: 0.25 })} style={{ flex: 1, padding: 8, borderRadius: 8, backgroundColor: theme.colors.surfaceElevated }}><AppText variant="caption" align="center">ECHO</AppText></Pressable></View><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexDirection: 'row-reverse', gap: 6, marginTop: 10 }}><Pressable accessibilityRole="button" accessibilityLabel={`تفعيل Chorus للمسار ${id}`} onPress={() => activateDeckEffect(id, 'chorus')} style={{ padding: 7, borderRadius: 8, backgroundColor: theme.colors.surfaceElevated }}><AppText variant="caption">CHORUS</AppText></Pressable><Pressable accessibilityRole="button" accessibilityLabel={`تفعيل Flanger للمسار ${id}`} onPress={() => activateDeckEffect(id, 'flanger')} style={{ padding: 7, borderRadius: 8, backgroundColor: theme.colors.surfaceElevated }}><AppText variant="caption">FLANGER</AppText></Pressable><Pressable accessibilityRole="button" accessibilityLabel={`تفعيل Phaser للمسار ${id}`} onPress={() => activateDeckEffect(id, 'phaser')} style={{ padding: 7, borderRadius: 8, backgroundColor: theme.colors.surfaceElevated }}><AppText variant="caption">PHASER</AppText></Pressable><Pressable accessibilityRole="button" accessibilityLabel={`تفعيل التشويه للمسار ${id}`} onPress={() => activateDeckEffect(id, 'distortion')} style={{ padding: 7, borderRadius: 8, backgroundColor: theme.colors.surfaceElevated }}><AppText variant="caption">DRIVE</AppText></Pressable><Pressable accessibilityRole="button" accessibilityLabel={`تفعيل Noise Gate للمسار ${id}`} onPress={() => activateDeckEffect(id, 'noiseGate')} style={{ padding: 7, borderRadius: 8, backgroundColor: theme.colors.surfaceElevated }}><AppText variant="caption">GATE</AppText></Pressable></ScrollView></View>;

  return <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }}><ScrollView ref={scrollRef} contentContainerStyle={{ padding: 16, paddingBottom: 120 }} stickyHeaderIndices={[1]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
    <WorkspaceTabs active={workspace} onSelect={focusWorkspace} />
    <WorkspaceHeader active={workspace} onPrevious={() => cycleWorkspace(-1)} onNext={() => cycleWorkspace(1)} />
    {workspace === 'sidecar' && <SidecarUniversalMixer state={liveMixer} meter={liveMeter} volume={volume} selectedChannel={selectedChannel} onSelectChannel={setSelectedChannel} onPatch={patchLiveMixer} onVolume={updateVolume} />}
    {workspace === 'studio' && <View onLayout={rememberSection('studio')} style={{ marginTop: 16, padding: 16, borderRadius: 20, backgroundColor: '#111827', borderWidth: 1, borderColor: '#475569' }}><ProStudioPanel selectedId={proPresetId} onSelect={applyProStudioPreset} modules={proModules} onToggle={toggleProModule} /></View>}
    <View style={{ display: workspace === 'console' ? 'flex' : 'none' }}>
    <View style={{ display: workspace === 'console' ? 'flex' : 'none', flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between' }}><View><AppText variant="display">MUSIC MIXER</AppText><AppText variant="caption" color="secondary">PLAYBACK CONSOLE • MASTER • MONITOR</AppText></View><View accessibilityLabel="شعار الميكسر" style={{ width: 54, height: 54, borderRadius: 27, backgroundColor: theme.colors.primary, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="musical-notes" size={25} color="#FFF" /></View></View>
    <View style={{ display: workspace === 'console' ? 'flex' : 'none', marginTop: 16, padding: 16, borderRadius: 20, backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.primary }}><View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center' }}><View style={{ flex: 1, alignItems: 'flex-end' }}><AppText variant="body" style={{ fontFamily: 'Cairo-SemiBold' }}>{trackTitle}</AppText><AppText variant="caption" color="secondary">{cached ? 'محفوظ أوفلاين' : 'بث مباشر / جاري التخزين'} • {formatTime(progress.position)} / {formatTime(progress.duration)}</AppText></View><Ionicons name={cached ? 'cloud-done' : 'radio'} size={24} color={cached ? '#36C275' : theme.colors.primary} /></View><View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 10, marginTop: 16 }}><AppText variant="caption">MASTER</AppText><Slider value={volume} onChange={updateVolume} width={Math.min(210, Math.max(150, width - 150))} label="مستوى الصوت الرئيسي" /><AppText variant="caption" color="tertiary">{Math.round(volume * 100)}%</AppText></View></View>
    <View onLayout={rememberSection('console')} style={{ display: workspace === 'console' ? 'flex' : 'none', marginTop: 22, marginBottom: 10, flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center' }}><AppText variant="title">DUAL DECK REMIX</AppText><AppText variant="caption" color="tertiary">A/B • CROSSFADE • SYNC</AppText></View><View style={{ flexDirection: compact ? 'column' : 'row', gap: 10 }}>{deckCard('A', deckA, '#FF6B5E')}{deckCard('B', deckB, '#57B9E8')}</View><View style={{ marginTop: 12, padding: 14, borderRadius: 16, backgroundColor: theme.colors.surface }}><View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between' }}><AppText variant="caption">CROSSFADER</AppText><AppText variant="caption" color="tertiary">A ← MIX → B</AppText></View><Slider value={crossfade} onChange={updateCrossfade} width={compact ? width - 64 : Math.min(width - 64, 520)} /><View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', marginTop: 4 }}><AppText variant="caption" color="tertiary">DECK B</AppText><AppText variant="caption" color="tertiary">DECK A</AppText></View></View><View style={{ flexDirection: 'row-reverse', justifyContent: 'center', marginTop: 10 }}><ActionButton icon={remixPlaying ? 'pause' : 'play'} label={remixPlaying ? 'إيقاف Remix' : 'تشغيل Remix'} onPress={() => { void toggleRemix(); }} active={remixPlaying} /><ActionButton icon="stop" label="إيقاف" onPress={() => { void stopRemix(); setRemixPlaying(false); }} /><ActionButton icon="download" label={exporting ? `${Math.round(exportProgress)}%` : 'Export'} onPress={() => { void exportCurrentRemix(); }} active={exporting} /><ActionButton icon="musical-notes" label={nativeExporting ? 'JUCE…' : 'JUCE WAV'} onPress={() => { void exportNativeDsp(); }} active={nativeExporting} /><ActionButton icon={realtimeNative ? 'stop-circle' : 'radio'} label={realtimeNative ? 'STOP LIVE' : 'LIVE JUCE'} onPress={toggleRealtimeNative} active={realtimeNative} /></View>
    <View style={{ display: workspace === 'console' ? 'flex' : 'none', marginTop: 22, marginBottom: 10, flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center' }}><AppText variant="title">قنوات التحكم</AppText><AppText variant="caption" color="tertiary">LIVE ANALOG CONSOLE • RESPONSIVE</AppText></View>
    <View onLayout={rememberSection('console')} style={{ display: workspace === 'console' ? 'flex' : 'none', padding: 12, borderRadius: 5, backgroundColor: '#111419', borderWidth: 1, borderColor: liveMeter.recording ? '#39D98A' : '#303640' }}><View style={{ height: 34, borderRadius: 6, backgroundColor: '#0D0F12', flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 10, marginBottom: 8 }}><AppText variant="caption" style={{ color: '#D7A84E', fontFamily: 'Cairo-SemiBold' }}>NOUR LIFE • SIDECAR CONSOLE</AppText><View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}><View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: liveMeter.recording ? '#39D98A' : '#59616D' }} /><AppText variant="caption" style={{ color: '#7E8794', fontSize: 9 }}>{liveMeter.recording ? 'LIVE DSP' : 'DSP READY'}</AppText><Pressable accessibilityRole="button" accessibilityLabel={liveMeter.recording ? 'إيقاف مدخل الميكروفون' : 'تشغيل مدخل الميكروفون'} onPress={() => { void (liveMeter.recording ? disarmLiveMixer() : armLiveMixer()); }} style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 5, backgroundColor: liveMeter.recording ? '#3B2024' : '#193A2C' }}><AppText variant="caption" style={{ color: liveMeter.recording ? '#FF837B' : '#62E6A4', fontSize: 9 }}>{liveMeter.recording ? 'STOP' : 'ARM MIC'}</AppText></Pressable></View></View><View style={{ marginBottom: 8, padding: 8, borderRadius: 3, backgroundColor: '#20252C', borderWidth: 1, borderColor: '#3A414B' }}><AppText variant="caption" style={{ color: '#88929F', fontSize: 9, marginBottom: 6 }}>INPUT / PATCH BAY • CHANNELS → BUSES → MASTER</AppText><View style={{ flexDirection: 'row-reverse', gap: 8 }}>{[0, 1, 2, 3, 4, 5].map((index) => <View key={index} style={{ flex: 1, alignItems: 'center', gap: 3 }}><View style={{ width: 20, height: 20, borderRadius: 10, borderWidth: 3, borderColor: '#0B0D10', backgroundColor: '#59616D', shadowColor: '#000', shadowOpacity: 0.8, shadowRadius: 2 }} /><View style={{ width: 14, height: 8, borderRadius: 2, backgroundColor: '#0B0D10' }} /><AppText variant="caption" style={{ color: '#A9AFB8', fontSize: 8 }}>{`IN ${String(index + 1).padStart(2, '0')}`}</AppText></View>)}</View></View><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexDirection: 'row-reverse', gap: 6 }}>{[0, 1, 2, 3, 4, 5].map((index) => channelStrip(index, ['#E45B55', '#D7A84E', '#5C9BD5', '#55B889', '#C16AD9', '#E68A4D'][index]))}<View style={{ width: compact ? 104 : 124, minHeight: 382, padding: 10, borderRadius: 4, backgroundColor: '#252A32', borderWidth: 1, borderColor: '#D7A84E', alignItems: 'center' }}><AppText variant="caption" style={{ color: '#D7A84E', fontFamily: 'Cairo-SemiBold' }}>MASTER</AppText><View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>{rotaryKnob('MAIN', liveMixer.master, '#D7A84E', (v) => patchLiveMixer({ master: v }))}{rotaryKnob('MON', liveMeter.level, '#55B889', () => { void (liveMeter.recording ? disarmLiveMixer() : armLiveMixer()); })}</View><View accessibilityLabel="عداد مستوى الخرج الرئيسي" style={{ width: 7, height: 108, marginTop: 14, borderRadius: 4, backgroundColor: '#101216', justifyContent: 'flex-end' }}><View style={{ width: 7, height: `${Math.max(4, liveMeter.level * 100)}%`, borderRadius: 4, backgroundColor: liveMeter.peak > 0.85 ? '#E45B55' : '#D7A84E' }} /></View><Pressable accessibilityRole="adjustable" accessibilityLabel="مستوى الخرج الرئيسي" accessibilityValue={{ min: 0, max: 100, now: Math.round(liveMixer.master * 100), text: `${Math.round(liveMixer.master * 100)}%` }} onPress={(event) => patchLiveMixer({ master: clamp(1 - event.nativeEvent.locationY / 142) })} style={{ width: 42, height: 74, marginTop: 10, borderRadius: 4, backgroundColor: '#111318', justifyContent: 'flex-end', alignItems: 'center' }}><View style={{ width: 34, height: 12, borderRadius: 3, backgroundColor: '#D7A84E', marginBottom: `${Math.max(0, (1 - liveMixer.master) * 58)}%` }} /></Pressable><AppText variant="caption" style={{ color: '#A9AFB8', fontSize: 9, marginTop: 9 }}>MASTER OUT</AppText></View></ScrollView><View style={{ marginTop: 10, padding: 12, borderRadius: 6, backgroundColor: '#0B0E13', borderWidth: 1, borderColor: '#3A414B' }}><View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center' }}><AppText variant="caption" style={{ color: '#FBBF24', fontFamily: 'Cairo-SemiBold' }}>CHANNEL INSPECTOR • LINE {String(selectedChannel + 1).padStart(2, '0')}</AppText><AppText variant="caption" color="tertiary">SELECTED STRIP / INSERTS / SENDS</AppText></View><View style={{ flexDirection: 'row-reverse', justifyContent: 'space-around', alignItems: 'center', marginTop: 12, gap: 12 }}>{rotaryKnob('GAIN', liveMixer.channelVolumes[selectedChannel] ?? 0, '#38BDF8', (v) => { const values = [...liveMixer.channelVolumes]; values[selectedChannel] = v; patchLiveMixer({ channelVolumes: values }); })}{rotaryKnob('PAN', ((liveMixer.channelPans[selectedChannel] ?? 0) + 1) / 2, '#A78BFA', (v) => { const values = [...liveMixer.channelPans]; values[selectedChannel] = v * 2 - 1; patchLiveMixer({ channelPans: values }); })}<View style={{ gap: 6, flexDirection: 'row-reverse' }}><Pressable accessibilityRole="button" accessibilityLabel="كتم القناة المحددة" onPress={() => { const values = [...liveMixer.channelMutes]; values[selectedChannel] = !values[selectedChannel]; patchLiveMixer({ channelMutes: values }); }} style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 5, backgroundColor: liveMixer.channelMutes[selectedChannel] ? '#E45B55' : '#20252C' }}><AppText variant="caption">MUTE</AppText></Pressable><Pressable accessibilityRole="button" accessibilityLabel="عزل القناة المحددة" onPress={() => { const values = [...liveMixer.channelSolos]; values[selectedChannel] = !values[selectedChannel]; patchLiveMixer({ channelSolos: values }); }} style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 5, backgroundColor: liveMixer.channelSolos[selectedChannel] ? '#D7A84E' : '#20252C' }}><AppText variant="caption">SOLO</AppText></Pressable></View></View></View></View>
    </View>
    <View style={{ display: workspace === 'transport' ? 'flex' : 'none', marginTop: 22, padding: 14, borderRadius: 18, backgroundColor: theme.colors.surface }}><AppText variant="caption" color="secondary">سرعة التشغيل الفعلية</AppText><View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 12, marginTop: 10 }}><Slider value={(speed - 0.5) / 1.5} onChange={updateSpeed} width={Math.min(250, Math.max(160, width - 120))} /><AppText variant="body">{speed.toFixed(2)}x</AppText></View></View>
    <View style={{ display: workspace === 'effects' ? 'flex' : 'none' }}>
    <View style={{ display: workspace === 'effects' ? 'flex' : 'none', marginTop: 22, marginBottom: 10, flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center' }}><AppText variant="title">FX RACK / DSP</AppText><AppText variant="caption" color="tertiary">EQ • DYN • TIME</AppText></View><View onLayout={rememberSection('effects')} style={{ display: workspace === 'effects' ? 'flex' : 'none', padding: 14, borderRadius: 18, backgroundColor: theme.colors.surface, gap: 14 }}><View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 10 }}><AppText variant="caption" style={{ width: 82 }}>REVERB</AppText><Slider value={fx.reverb} onChange={(value) => updateFx({ reverb: value })} width={compact ? Math.max(110, width - 150) : 240} /><AppText variant="caption" color="tertiary">{Math.round(fx.reverb * 100)}%</AppText></View><View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 10 }}><AppText variant="caption" style={{ width: 82 }}>ECHO</AppText><Slider value={fx.delay} onChange={(value) => updateFx({ delay: value })} width={compact ? Math.max(110, width - 150) : 240} /><AppText variant="caption" color="tertiary">{Math.round(fx.delay * 100)}%</AppText></View><View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 10 }}><AppText variant="caption" style={{ width: 82 }}>COMP</AppText><Slider value={fx.compressor} onChange={(value) => updateFx({ compressor: value })} width={compact ? Math.max(110, width - 150) : 240} /><AppText variant="caption" color="tertiary">{Math.round(fx.compressor * 100)}%</AppText></View><View style={{ marginTop: 4, paddingTop: 10, borderTopWidth: 1, borderTopColor: theme.colors.border, gap: 10 }}><AppText variant="caption" color="secondary">NOISE GATE / EXPANDER • JUCE DSP</AppText><View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 8 }}><Pressable accessibilityRole="switch" accessibilityLabel={noiseGate.enabled ? 'إيقاف Noise Gate' : 'تشغيل Noise Gate'} accessibilityState={{ checked: noiseGate.enabled }} onPress={() => setNoiseGate((value) => ({ ...value, enabled: !value.enabled }))} style={{ minWidth: 92, minHeight: 40, paddingHorizontal: 10, borderRadius: 10, backgroundColor: noiseGate.enabled ? '#22C55E' : theme.colors.surfaceElevated, justifyContent: 'center', alignItems: 'center' }}><AppText variant="caption" style={{ color: noiseGate.enabled ? '#06130A' : theme.colors.textPrimary }}>GATE {noiseGate.enabled ? 'ON' : 'OFF'}</AppText></Pressable><View style={{ flex: 1 }}><AppText variant="caption">Gate threshold {noiseGate.thresholdDb} dB</AppText><Slider value={(noiseGate.thresholdDb + 100) / 100} onChange={(value) => setNoiseGate((current) => ({ ...current, thresholdDb: Math.round(value * 100 - 100) }))} width={compact ? 150 : 220} /></View></View><View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 8 }}><Pressable accessibilityRole="switch" accessibilityLabel={expander.enabled ? 'إيقاف Expander' : 'تشغيل Expander'} accessibilityState={{ checked: expander.enabled }} onPress={() => setExpander((value) => ({ ...value, enabled: !value.enabled }))} style={{ minWidth: 92, minHeight: 40, paddingHorizontal: 10, borderRadius: 10, backgroundColor: expander.enabled ? '#38BDF8' : theme.colors.surfaceElevated, justifyContent: 'center', alignItems: 'center' }}><AppText variant="caption" style={{ color: expander.enabled ? '#06202B' : theme.colors.textPrimary }}>EXP {expander.enabled ? 'ON' : 'OFF'}</AppText></Pressable><View style={{ flex: 1 }}><AppText variant="caption">Expander threshold {expander.thresholdDb} dB</AppText><Slider value={(expander.thresholdDb + 100) / 100} onChange={(value) => setExpander((current) => ({ ...current, thresholdDb: Math.round(value * 100 - 100) }))} width={compact ? 150 : 220} /></View></View></View><View style={{ marginTop: 4, paddingTop: 10, borderTopWidth: 1, borderTopColor: theme.colors.border, gap: 10 }}><AppText variant="caption" color="secondary">DYNAMIC EQ / TRANSIENT DSP</AppText><View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 8 }}><Pressable accessibilityRole="switch" accessibilityLabel={dynamicEq.enabled ? 'إيقاف Dynamic EQ' : 'تشغيل Dynamic EQ'} accessibilityState={{ checked: dynamicEq.enabled }} onPress={() => setDynamicEq((value) => ({ ...value, enabled: !value.enabled }))} style={{ minWidth: 92, minHeight: 40, paddingHorizontal: 10, borderRadius: 10, backgroundColor: dynamicEq.enabled ? '#A78BFA' : theme.colors.surfaceElevated, justifyContent: 'center', alignItems: 'center' }}><AppText variant="caption">DYN EQ {dynamicEq.enabled ? 'ON' : 'OFF'}</AppText></Pressable><View style={{ flex: 1 }}><AppText variant="caption">{dynamicEq.frequencyHz} Hz • threshold {dynamicEq.thresholdDb} dB</AppText><Slider value={(dynamicEq.thresholdDb + 80) / 80} onChange={(value) => setDynamicEq((current) => ({ ...current, thresholdDb: Math.round(value * 80 - 80) }))} width={compact ? 150 : 220} /></View></View><View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 8 }}><Pressable accessibilityRole="switch" accessibilityLabel={transientShaper.enabled ? 'إيقاف Transient Shaper' : 'تشغيل Transient Shaper'} accessibilityState={{ checked: transientShaper.enabled }} onPress={() => setTransientShaper((value) => ({ ...value, enabled: !value.enabled }))} style={{ minWidth: 92, minHeight: 40, paddingHorizontal: 10, borderRadius: 10, backgroundColor: transientShaper.enabled ? '#F59E0B' : theme.colors.surfaceElevated, justifyContent: 'center', alignItems: 'center' }}><AppText variant="caption">TRANSIENT {transientShaper.enabled ? 'ON' : 'OFF'}</AppText></Pressable><View style={{ flex: 1 }}><AppText variant="caption">Attack {Math.round(transientShaper.attack * 100)}% • Sustain {Math.round(transientShaper.sustain * 100)}%</AppText><Slider value={(transientShaper.attack + 1) / 2} onChange={(value) => setTransientShaper((current) => ({ ...current, attack: value * 2 - 1 }))} width={compact ? 150 : 220} /></View></View><View style={{ flexDirection: 'row-reverse', gap: 6, flexWrap: 'wrap' }}><Pressable accessibilityRole="switch" accessibilityState={{ checked: restoration.noiseReduction }} onPress={() => setRestoration((v) => ({ ...v, noiseReduction: !v.noiseReduction }))} style={{ padding: 10, borderRadius: 8, backgroundColor: restoration.noiseReduction ? '#22C55E' : theme.colors.surfaceElevated }}><AppText variant="caption">NOISE REDUCTION</AppText></Pressable><Pressable accessibilityRole="switch" accessibilityState={{ checked: restoration.deClick }} onPress={() => setRestoration((v) => ({ ...v, deClick: !v.deClick }))} style={{ padding: 10, borderRadius: 8, backgroundColor: restoration.deClick ? '#22C55E' : theme.colors.surfaceElevated }}><AppText variant="caption">DE-CLICK</AppText></Pressable><Pressable accessibilityRole="switch" accessibilityState={{ checked: restoration.deClip }} onPress={() => setRestoration((v) => ({ ...v, deClip: !v.deClip }))} style={{ padding: 10, borderRadius: 8, backgroundColor: restoration.deClip ? '#22C55E' : theme.colors.surfaceElevated }}><AppText variant="caption">DE-CLIP</AppText></Pressable><Pressable accessibilityRole="switch" accessibilityState={{ checked: humRemoval.enabled }} onPress={() => setHumRemoval((v) => ({ ...v, enabled: !v.enabled }))} style={{ padding: 10, borderRadius: 8, backgroundColor: humRemoval.enabled ? '#22C55E' : theme.colors.surfaceElevated }}><AppText variant="caption">HUM 50Hz</AppText></Pressable></View></View><View style={{ marginTop: 4, paddingTop: 10, borderTopWidth: 1, borderTopColor: theme.colors.border, gap: 10 }}><AppText variant="caption" color="secondary">VOICE / FORMANT / DE-REVERB • JUCE DSP</AppText><View style={{ flexDirection: 'row-reverse', gap: 6, flexWrap: 'wrap' }}><Pressable accessibilityRole="switch" accessibilityState={{ checked: voiceProcessing.enabled }} onPress={() => setVoiceProcessing((v) => ({ ...v, enabled: !v.enabled }))} style={{ padding: 10, borderRadius: 8, backgroundColor: voiceProcessing.enabled ? '#38BDF8' : theme.colors.surfaceElevated }}><AppText variant="caption">VOICE {voiceProcessing.enabled ? 'ON' : 'OFF'}</AppText></Pressable><Pressable accessibilityRole="switch" accessibilityState={{ checked: voiceProcessing.deReverb }} onPress={() => setVoiceProcessing((v) => ({ ...v, deReverb: !v.deReverb }))} style={{ padding: 10, borderRadius: 8, backgroundColor: voiceProcessing.deReverb ? '#A78BFA' : theme.colors.surfaceElevated }}><AppText variant="caption">DE-REVERB {voiceProcessing.deReverb ? 'ON' : 'OFF'}</AppText></Pressable></View><AppText variant="caption" color="tertiary">Formant shift {voiceProcessing.formantShiftSemitones > 0 ? '+' : ''}{voiceProcessing.formantShiftSemitones} st • Presence {voiceProcessing.presence.toFixed(1)} dB</AppText><Slider label="تحريك الفورمانت" value={(voiceProcessing.formantShiftSemitones + 12) / 24} onChange={(value) => setVoiceProcessing((v) => ({ ...v, formantShiftSemitones: Math.round(value * 24 - 12) }))} width={compact ? 180 : 240} /><Slider label="وضوح الصوت" value={(voiceProcessing.presence + 12) / 24} onChange={(value) => setVoiceProcessing((v) => ({ ...v, presence: value * 24 - 12 }))} width={compact ? 180 : 240} /><Slider label="إزالة صدى الغرفة" value={voiceProcessing.deReverbAmount} onChange={(value) => setVoiceProcessing((v) => ({ ...v, deReverbAmount: value }))} width={compact ? 180 : 240} /></View><View style={{ marginTop: 4, paddingTop: 10, borderTopWidth: 1, borderTopColor: theme.colors.border, gap: 10 }}><AppText variant="caption" color="secondary">AGC / UPWARD / SATURATION • JUCE DSP</AppText><Pressable accessibilityRole="switch" accessibilityState={{ checked: sidechain.enabled }} onPress={() => setSidechain((v) => ({ ...v, enabled: !v.enabled }))} style={{ padding: 10, borderRadius: 8, backgroundColor: sidechain.enabled ? '#F97316' : theme.colors.surfaceElevated }}><AppText variant="caption">SIDECHAIN {sidechain.enabled ? 'ON' : 'OFF'} • {sidechain.thresholdDb}dB / {sidechain.ratio}:1</AppText></Pressable><View style={{ flexDirection: 'row-reverse', gap: 6, flexWrap: 'wrap' }}><Pressable accessibilityRole="switch" accessibilityState={{ checked: advancedProcessing.agcEnabled }} onPress={() => setAdvancedProcessing((v) => ({ ...v, agcEnabled: !v.agcEnabled }))} style={{ padding: 10, borderRadius: 8, backgroundColor: advancedProcessing.agcEnabled ? '#22C55E' : theme.colors.surfaceElevated }}><AppText variant="caption">AGC {advancedProcessing.agcEnabled ? 'ON' : 'OFF'}</AppText></Pressable><Pressable accessibilityRole="switch" accessibilityState={{ checked: advancedProcessing.upwardEnabled }} onPress={() => setAdvancedProcessing((v) => ({ ...v, upwardEnabled: !v.upwardEnabled }))} style={{ padding: 10, borderRadius: 8, backgroundColor: advancedProcessing.upwardEnabled ? '#22C55E' : theme.colors.surfaceElevated }}><AppText variant="caption">UPWARD {advancedProcessing.upwardEnabled ? 'ON' : 'OFF'}</AppText></Pressable><Pressable accessibilityRole="switch" accessibilityState={{ checked: advancedProcessing.saturationEnabled }} onPress={() => setAdvancedProcessing((v) => ({ ...v, saturationEnabled: !v.saturationEnabled }))} style={{ padding: 10, borderRadius: 8, backgroundColor: advancedProcessing.saturationEnabled ? '#F59E0B' : theme.colors.surfaceElevated }}><AppText variant="caption">TAPE/TUBE {advancedProcessing.saturationEnabled ? 'ON' : 'OFF'}</AppText></Pressable></View><AppText variant="caption" color="tertiary">AGC target {advancedProcessing.agcTargetDb} dB • saturation mix {Math.round(advancedProcessing.saturationMix * 100)}%</AppText><Slider label="مقدار تشبع الشريط" value={advancedProcessing.saturationMix} onChange={(value) => setAdvancedProcessing((v) => ({ ...v, saturationMix: value }))} width={compact ? 180 : 240} /></View><View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8, paddingTop: 10, borderTopWidth: 1, borderTopColor: theme.colors.border }}><Pressable accessibilityRole="switch" accessibilityState={{ checked: multibandCompressor.enabled }} onPress={() => setMultibandCompressor((v) => ({ ...v, enabled: !v.enabled }))} style={{ padding: 10, borderRadius: 8, backgroundColor: multibandCompressor.enabled ? '#F97316' : theme.colors.surfaceElevated }}><AppText variant="caption">MULTIBAND COMP {multibandCompressor.enabled ? 'ON' : 'OFF'}</AppText></Pressable><Pressable accessibilityRole="switch" accessibilityState={{ checked: deEsser.enabled }} onPress={() => setDeEsser((v) => ({ ...v, enabled: !v.enabled }))} style={{ padding: 10, borderRadius: 8, backgroundColor: deEsser.enabled ? '#38BDF8' : theme.colors.surfaceElevated }}><AppText variant="caption">DE-ESSER {deEsser.enabled ? 'ON' : 'OFF'}</AppText></Pressable></View><EqCurve values={eq31} filterTypes={eqFilterTypes} onChange={(index, gain) => setEq31((current) => { const next = [...current]; next[index] = gain; return next; })} onFilterType={(index, filterType) => setEqFilterTypes((current) => { const next = [...current]; next[index] = filterType; return next; })} /><AppText variant="caption" color="secondary">4-BAND QUICK CONTROLS</AppText><View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', gap: 8 }}>{fx.eq.map((value, index) => <View key={index} style={{ flex: 1, alignItems: 'center' }}><AppText variant="caption">{['100', '500', '2K', '8K'][index]}</AppText><Slider value={(value + 20) / 40} onChange={(next) => updateEqBand(index, next * 40 - 20)} width={compact ? Math.max(48, (width - 82) / 4) : 88} /><AppText variant="caption" color="tertiary">{Math.round(value)}dB</AppText></View>)}</View></View>
    </View>
    <View onLayout={rememberSection('mastering')} style={{ display: workspace === 'mastering' ? 'flex' : 'none', marginTop: 14, padding: 14, borderRadius: 18, backgroundColor: '#111827', borderWidth: 1, borderColor: '#475569', gap: 12 }}><View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between' }}><AppText variant="caption" style={{ color: '#FBBF24' }}>MASTERING WORKSPACE</AppText><Pressable accessibilityRole="switch" accessibilityState={{ checked: mastering.bypass }} onPress={() => setMastering((v) => ({ ...v, bypass: !v.bypass }))} style={{ paddingHorizontal: 10, paddingVertical: 7, borderRadius: 8, backgroundColor: mastering.bypass ? '#64748B' : '#22C55E' }}><AppText variant="caption">{mastering.bypass ? 'BYPASS' : 'ACTIVE'}</AppText></Pressable></View><AppText variant="caption" color="tertiary">Ceiling {mastering.ceilingDb.toFixed(1)} dB • Release {Math.round(mastering.releaseMs)} ms</AppText><Slider label="حد السقف النهائي" value={(mastering.ceilingDb + 20) / 20} onChange={(value) => setMastering((v) => ({ ...v, ceilingDb: value * 20 - 20 }))} width={compact ? 200 : 280} /><Slider label="زمن تحرير المحدد" value={Math.min(1, mastering.releaseMs / 1000)} onChange={(value) => setMastering((v) => ({ ...v, releaseMs: Math.max(1, value * 1000) }))} width={compact ? 200 : 280} /><View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 }}><AppText variant="caption">LUFS-I {formatMetric(masterMetrics?.integratedLufs, 1)}</AppText><AppText variant="caption">LRA {formatMetric(masterMetrics?.loudnessRange, 1)}</AppText><AppText variant="caption">TP~ {formatMetric(masterMetrics?.truePeakApproxDb, 1)} dB</AppText><AppText variant="caption">DSP {performanceMetrics ? `${performanceMetrics.maxProcessMs.toFixed(2)} ms` : '--'}</AppText></View></View><View onLayout={rememberSection('analyzer')} style={{ marginTop: 14, padding: 14, borderRadius: 18, backgroundColor: '#101318', borderWidth: 1, borderColor: '#2D3642' }}><View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between' }}><AppText variant="caption" style={{ color: '#7DD3FC' }}>REAL-TIME FFT SPECTRUM</AppText><AppText variant="caption" color="tertiary">{spectrum.length ? 'NATIVE DSP' : 'WAITING FOR SIGNAL'}</AppText></View><View style={{ height: 92, flexDirection: 'row', alignItems: 'flex-end', gap: 2, marginTop: 10 }}>{Array.from({ length: 32 }, (_, index) => <View key={index} style={{ flex: 1, minWidth: 2, height: `${Math.max(3, Math.min(100, (spectrum[index] ?? 0) * 900))}%`, backgroundColor: index > 25 ? '#F97316' : '#38BDF8', borderRadius: 2 }} />)}</View></View>
    <View style={{ display: workspace === 'analyzer' ? 'flex' : 'none', marginTop: 14, padding: 14, borderRadius: 18, backgroundColor: '#101318', borderWidth: 1, borderColor: '#2D3642' }}><View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between' }}><AppText variant="caption" style={{ color: '#A78BFA' }}>MASTERING ANALYSIS</AppText><AppText variant="caption" color={masterMetrics?.clipping ? 'secondary' : 'tertiary'}>{masterMetrics?.clipping ? 'CLIP DETECTED' : 'SAFE'}</AppText><AppText variant="caption" color="tertiary">DSP {performanceMetrics ? `${performanceMetrics.maxProcessMs.toFixed(2)}ms/${performanceMetrics.blockBudgetMs.toFixed(2)}ms • underruns ${performanceMetrics.bufferUnderruns} • RAM~ ${(performanceMetrics.estimatedMemoryBytes / 1024).toFixed(0)}KB` : '--'}</AppText></View><View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', justifyContent: 'flex-start', gap: 8, marginTop: 10 }}><AppText variant="caption">RMS {`${formatMetric(masterMetrics?.rmsDb, 1)} dB`}</AppText><AppText variant="caption">PEAK {`${formatMetric(masterMetrics?.samplePeakDb, 1)} dB`}</AppText><AppText variant="caption">TP~ {`${formatMetric(masterMetrics?.truePeakApproxDb, 1)} dB`}</AppText><AppText variant="caption">LUFS-M {formatMetric(masterMetrics?.momentaryLufs, 1)}</AppText><AppText variant="caption">LUFS-I {formatMetric(masterMetrics?.integratedLufs, 1)}</AppText><AppText variant="caption">ST {formatMetric(masterMetrics?.shortTermLufs, 1)} • LRA {formatMetric(masterMetrics?.loudnessRange, 1)}</AppText><AppText variant="caption">CORR {formatMetric(masterMetrics?.stereoCorrelation, 2)}</AppText><AppText variant="caption">M/S {masterMetrics ? `${formatMetric(masterMetrics.midRms * 100, 0)}/${formatMetric(masterMetrics.sideRms * 100, 0)}` : '--'}</AppText></View><View style={{ height: 76, flexDirection: 'row', gap: 1, alignItems: 'flex-end', marginTop: 10 }}>{Array.from({ length: 64 }, (_, frame) => { const row = spectrogram[frame % Math.max(1, spectrogram.length)] ?? []; const energy = row.reduce((sum, value) => sum + value, 0) / Math.max(1, row.length); return <View key={frame} style={{ flex: 1, height: `${Math.max(3, Math.min(100, energy * 1400))}%`, backgroundColor: `rgba(167,139,250,${Math.min(1, 0.2 + energy * 100)})` }} />; })}</View><View style={{ height: 42, flexDirection: 'row', alignItems: 'center', gap: 1, marginTop: 10 }}>{Array.from({ length: 64 }, (_, index) => <View key={index} style={{ flex: 1, height: `${Math.max(3, Math.min(100, (waveform[index] ?? 0) * 180))}%`, backgroundColor: '#38BDF8', borderRadius: 1 }} />)}</View><View style={{ height: 56, marginTop: 8, overflow: 'hidden', backgroundColor: '#0B0E13' }}>{vectorscope.map(([mid, side], index) => <View key={index} style={{ position: 'absolute', left: `${Math.max(0, Math.min(100, 50 + side * 45))}%`, top: `${Math.max(0, Math.min(100, 50 - mid * 45))}%`, width: 3, height: 3, borderRadius: 2, backgroundColor: '#A78BFA' }} />)}</View></View>
    <View onLayout={rememberSection('routing')} style={{ display: workspace === 'routing' ? 'flex' : 'none', marginTop: 14, padding: 14, borderRadius: 18, backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: '#394452', gap: 12 }}><View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between' }}><AppText variant="caption" style={{ color: '#D7A84E' }}>ROUTING MATRIX / AUX BUS</AppText><AppText variant="caption" color="tertiary">MAIN → AUX → MASTER</AppText></View><View style={{ flexDirection: compact ? 'column' : 'row-reverse', gap: 10 }}><View style={{ flex: 1 }}><RoutingGraph /><AppText variant="caption">AUX SEND</AppText><Slider label="إرسال الناقل المساعد" value={auxSend} onChange={setAuxSend} width={compact ? Math.max(180, width - 72) : 160} /><AppText variant="caption" color="tertiary">{Math.round(auxSend * 100)}%</AppText></View><View style={{ flex: 1 }}><AppText variant="caption">AUX RETURN</AppText><Slider label="عودة الناقل المساعد" value={auxReturn} onChange={setAuxReturn} width={compact ? Math.max(180, width - 72) : 160} /><AppText variant="caption" color="tertiary">{Math.round(auxReturn * 100)}%</AppText></View><View style={{ flex: 1 }}><AppText variant="caption">STEREO WIDTH</AppText><Slider label="اتساع الاستيريو" value={stereoWidth} onChange={setStereoWidth} width={compact ? Math.max(180, width - 72) : 160} /><AppText variant="caption" color="tertiary">{Math.round(stereoWidth * 200 - 100)}%</AppText></View></View></View>
    <View style={{ display: workspace === 'transport' ? 'flex' : 'none' }}>
    <View onLayout={rememberSection('transport')} style={{ display: workspace === 'transport' ? 'flex' : 'none', marginTop: 22, marginBottom: 10, flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center' }}><View><AppText variant="title">وحدة النقل</AppText><AppText variant="caption" color="tertiary">TRANSPORT / CUE</AppText></View></View><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexDirection: 'row-reverse', gap: 8, backgroundColor: theme.colors.surface, borderRadius: 18, padding: 12 }} accessibilityLabel="أدوات تشغيل الترنيمة"><ActionButton icon="play-skip-back" label="السابق" onPress={() => { try { TrackPlayer.skipToPrevious(); } catch {} }} /><ActionButton icon="play-back" label="−10 ث" onPress={() => seek(-10)} /><ActionButton icon={playing ? 'pause' : 'play'} label={playing ? 'إيقاف' : 'تشغيل'} onPress={togglePlay} active={playing} /><ActionButton icon="play-forward" label="+10 ث" onPress={() => seek(10)} /><ActionButton icon="play-skip-forward" label="التالي" onPress={() => { try { TrackPlayer.skipToNext(); } catch {} }} /><ActionButton icon="repeat" label="تكرار" onPress={toggleRepeat} active={repeat} /></ScrollView>
    </View>
    <View style={{ display: workspace === 'studio' ? 'flex' : 'none' }}>
    <View style={{ display: workspace === 'studio' ? 'flex' : 'none', marginTop: 22, marginBottom: 10, flexDirection: compact ? 'column' : 'row-reverse', alignItems: compact ? 'stretch' : 'center', gap: 8 }}><AppText variant="title">SCENES / PRESETS</AppText><Pressable accessibilityRole="button" accessibilityLabel="حفظ ومشاركة إعداد الميكسر" onPress={() => { void saveCurrentPreset(); }} style={{ minHeight: 44, paddingHorizontal: 12, borderRadius: 10, backgroundColor: theme.colors.primary, justifyContent: 'center' }}><AppText variant="caption" style={{ color: theme.colors.surface }}>SAVE / SHARE</AppText></Pressable></View><View style={{ flexDirection: 'row-reverse', gap: 8, flexWrap: 'wrap' }}>{[['ترنيم', 0.9, 1], ['هادئ', 0.65, 0.75], ['محايد', 0.85, 1]].map(([label, nextVolume, nextSpeed]) => <Pressable key={String(label)} accessibilityRole="button" accessibilityLabel={`تطبيق إعداد ${String(label)}`} onPress={() => preset(nextVolume as number, nextSpeed as number)} style={{ flex: 1, minWidth: 100, minHeight: 64, padding: 14, borderRadius: 14, backgroundColor: theme.colors.surface, alignItems: 'center', justifyContent: 'center' }}><AppText variant="caption">{label}</AppText><AppText variant="caption" color="tertiary">{nextSpeed}x • {Math.round((nextVolume as number) * 100)}%</AppText></Pressable>)}{['A', 'B', 'C'].map((name) => <Pressable key={name} accessibilityRole="button" accessibilityLabel={scenes[name] ? `استدعاء المشهد ${name}. اضغط مطولًا للحفظ` : `المشهد ${name}. اضغط مطولًا للحفظ`} onLongPress={() => { void saveScene(name); }} onPress={() => recallScene(name)} style={{ minWidth: 58, minHeight: 64, padding: 14, borderRadius: 14, backgroundColor: scenes[name] ? theme.colors.primary : theme.colors.surface, alignItems: 'center', justifyContent: 'center' }}><AppText variant="caption" style={{ color: scenes[name] ? theme.colors.surface : theme.colors.textPrimary }}>SCENE {name}</AppText><AppText variant="caption" color="tertiary">{scenes[name] ? `${scenes[name].speed}x` : 'hold save'}</AppText></Pressable>)}</View><AutomationPanel lane={automationLane} enabled={automationOn} onToggle={() => setAutomationOn((value) => !value)} onChange={setAutomationLane} />
    </View>
    <AppText variant="caption" color="tertiary" style={{ marginTop: 18, textAlign: 'center' }}>التحكم الصوتي فعلي: @nour/rntp-player للنقل، وreact-native-audio-api لمحرك Native Graph مع فلاتر EQ وEcho وPan وMute/Solo وعدادات مستوى. زر ARM MIC هو الذي يطلب صلاحية الميكروفون.</AppText>
  </ScrollView><Modal visible={deckPicker !== null} transparent animationType="slide" onRequestClose={() => { if (!deckLoading) setDeckPicker(null); }}><View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.72)' }}><View style={{ maxHeight: '78%', padding: 18, borderTopLeftRadius: 24, borderTopRightRadius: 24, backgroundColor: theme.colors.background }}><View style={{ flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}><AppText variant="title">اختيار Deck {deckPicker}</AppText><Pressable accessibilityRole="button" accessibilityLabel="إغلاق اختيار المسار" disabled={Boolean(deckLoading)} onPress={() => setDeckPicker(null)}><AppText variant="body" style={{ color: theme.colors.primary }}>إغلاق</AppText></Pressable></View><AppText variant="caption" color="secondary" style={{ textAlign: 'right', marginBottom: 10 }}>اختر ترنيمة محفوظة محليًا لتثبيتها في هذا المسار</AppText><ScrollView>{library.map((item) => <Pressable key={`${item.videoId}-${item.localUri}`} accessibilityRole="button" accessibilityLabel={`اختيار ترنيمة ${item.title}`} disabled={Boolean(deckLoading)} onPress={() => { void selectDeck(item); }} style={{ flexDirection: 'row-reverse', alignItems: 'center', padding: 14, marginBottom: 8, borderRadius: 14, backgroundColor: theme.colors.surface, opacity: deckLoading ? 0.65 : 1 }}><View style={{ flex: 1, alignItems: 'flex-end' }}><AppText variant="body" numberOfLines={1}>{item.title}</AppText><AppText variant="caption" color="tertiary">{item.localUri.split('/').pop()}</AppText></View>{deckLoading === deckPicker ? <ActivityIndicator color={theme.colors.primary} /> : <Ionicons name="musical-note" size={22} color={theme.colors.primary} />}</Pressable>)}</ScrollView></View></View></Modal></SafeAreaView>;
}
