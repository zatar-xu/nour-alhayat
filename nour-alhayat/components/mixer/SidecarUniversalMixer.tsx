import { useMemo, useState } from 'react';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from '@/components/ui/AppText';
import { useTheme } from '@/providers/ThemeProvider';
import type { MixerState } from '@/services/mixer/engine';
import type { MixerMeter } from '@/services/mixer/engine';

type Page = 'mixer' | 'routing' | 'fx' | 'monitoring' | 'scenes' | 'recorder' | 'controls' | 'setup';
type Props = {
  state: MixerState;
  meter: MixerMeter;
  volume: number;
  selectedChannel: number;
  onSelectChannel: (index: number) => void;
  onPatch: (patch: Partial<MixerState>) => void;
  onVolume: (value: number) => void;
  onPage?: (page: Page) => void;
};

const PAGES: Array<[Page, string]> = [
  ['mixer', 'MIXER'], ['routing', 'ROUTING'], ['fx', 'FX RACK'], ['monitoring', 'MONITORING'],
  ['scenes', 'SCENES'], ['recorder', 'RECORDER'], ['controls', 'CONTROLS'], ['setup', 'SETUP'],
];
const BANKS = ['ALL', 'CHANNELS', 'AUX', 'BUSES', 'MAINS', 'MATRICES', 'DCAS'];
const COLORS = ['#7C3AED', '#06B6D4', '#22C55E', '#EAB308', '#F97316', '#EC4899', '#3B82F6', '#14B8A6'];

function Button({ label, active = false, onPress }: { label: string; active?: boolean; onPress?: () => void }) {
  return <Pressable onPress={onPress} style={{ minHeight: 34, paddingHorizontal: 13, borderRadius: 4, borderWidth: 1, borderColor: active ? '#66A8FF' : '#3B424D', backgroundColor: active ? '#73A9EE' : '#252A31', justifyContent: 'center', alignItems: 'center' }}><AppText variant="caption" style={{ color: active ? '#081018' : '#D9DEE7', fontSize: 10, fontFamily: 'Cairo-SemiBold' }}>{label}</AppText></Pressable>;
}

function Meter({ level, peak }: { level: number; peak: number }) {
  return <View style={{ width: 13, height: 64, backgroundColor: '#0D1116', padding: 2, justifyContent: 'flex-end', gap: 1 }}>
    {Array.from({ length: 14 }, (_, i) => { const on = i / 14 < level; const color = i > 11 ? '#F05252' : i > 9 ? '#F0C34E' : '#38D996'; return <View key={i} style={{ height: 3, backgroundColor: on ? color : '#28303A', opacity: peak > 0.9 && i > 11 ? 1 : 0.95 }} />; })}
  </View>;
}

function Fader({ value, onChange, accent }: { value: number; onChange: (value: number) => void; accent: string }) {
  return <Pressable accessibilityRole="adjustable" onPress={(event) => onChange(Math.max(0, Math.min(1, 1 - event.nativeEvent.locationY / 176)))} style={{ width: 42, height: 176, borderRadius: 3, backgroundColor: '#0C0F13', borderWidth: 1, borderColor: '#3C444E', justifyContent: 'flex-end', alignItems: 'center' }}>
    <View pointerEvents="none" style={{ position: 'absolute', top: 8, bottom: 8, width: 1, backgroundColor: '#505965' }} />
    <View pointerEvents="none" style={{ width: 36, height: 14, borderRadius: 2, backgroundColor: accent, marginBottom: Math.max(0, Math.min(156, value * 156)) }} />
  </Pressable>;
}

function Strip({ index, value, pan, muted, solo, meter, selected, onSelect, onVolume, onToggle }: { index: number; value: number; pan: number; muted: boolean; solo: boolean; meter: MixerMeter; selected: boolean; onSelect: () => void; onVolume: (value: number) => void; onToggle: (key: 'mute' | 'solo') => void }) {
  const color = COLORS[index % COLORS.length];
  return <Pressable onPress={onSelect} style={{ width: 92, minHeight: 378, backgroundColor: selected ? '#252B34' : '#1A1E24', borderWidth: selected ? 2 : 1, borderColor: selected ? '#72AAFF' : '#353D48', padding: 6, alignItems: 'center' }}>
    <View style={{ width: '100%', height: 34, backgroundColor: color, padding: 4, justifyContent: 'center' }}><AppText variant="caption" style={{ color: '#071018', fontSize: 9, fontFamily: 'Cairo-SemiBold' }}>{`CH ${index + 1}`}</AppText><AppText variant="caption" style={{ color: '#071018', fontSize: 9 }}>{index % 3 === 0 ? 'HYMN' : index % 3 === 1 ? 'VOICE' : 'AMBIENCE'}</AppText></View>
    <View style={{ width: '100%', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginVertical: 7 }}><AppText variant="caption" style={{ color: '#AEB7C4', fontSize: 8 }}>INPUT</AppText><Meter level={meter.level} peak={meter.peak} /></View>
    <View style={{ width: '100%', height: 20, backgroundColor: '#0E1217', justifyContent: 'center', paddingHorizontal: 4 }}><AppText variant="caption" style={{ color: '#AEB7C4', fontSize: 8 }}>EQ • GATE • DYN</AppText></View>
    <View style={{ flexDirection: 'row', gap: 5, marginVertical: 8 }}><View style={{ width: 19, height: 19, borderRadius: 10, borderWidth: 2, borderColor: color }} /><View style={{ width: 19, height: 19, borderRadius: 10, borderWidth: 2, borderColor: '#657080' }} /></View>
    <View style={{ flexDirection: 'row', gap: 5, marginBottom: 7 }}><Button label="MUTE" active={muted} onPress={() => onToggle('mute')} /><Button label="SOLO" active={solo} onPress={() => onToggle('solo')} /></View>
    <Fader value={value} onChange={onVolume} accent={color} />
    <AppText variant="caption" style={{ color: '#39D996', marginTop: 7, fontSize: 10 }}>{`${Math.round(value * 24 - 12)}.0 dB`}</AppText>
    <AppText variant="caption" style={{ color: '#7F8A99', fontSize: 8 }}>{`PAN ${Math.round(pan * 100)}`}</AppText>
  </Pressable>;
}

export default function SidecarUniversalMixer({ state, meter, volume, selectedChannel, onSelectChannel, onPatch, onVolume, onPage }: Props) {
  const { theme } = useTheme();
  const { width } = useWindowDimensions();
  const [page, setPage] = useState<Page>('mixer');
  const [bank, setBank] = useState('ALL');
  const [inspectorTab, setInspectorTab] = useState<'CHAIN' | 'SENDS' | 'STRIP'>('CHAIN');
  const channels = useMemo(() => Array.from({ length: Math.max(8, state.channelVolumes.length) }, (_, i) => i), [state.channelVolumes.length]);
  const navigate = (next: Page) => { setPage(next); onPage?.(next); };
  const updateChannel = (index: number, patch: Partial<MixerState>) => onPatch(patch);
  return <View style={{ backgroundColor: '#101318', borderWidth: 1, borderColor: '#3A424D', minHeight: Math.max(620, width * 0.62), overflow: 'hidden' }}>
    <View style={{ height: 48, backgroundColor: '#1C2026', borderBottomWidth: 1, borderBottomColor: '#343B45', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, gap: 4 }}><View style={{ width: 170 }}><AppText variant="title" style={{ color: '#F1F4F8', fontSize: 16 }}>Universal Mixer</AppText><AppText variant="caption" style={{ color: '#7F8A99', fontSize: 8 }}>● LOCAL • NOUR LIFE</AppText></View><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 4, alignItems: 'center' }}>{PAGES.map(([key, label]) => <Button key={key} label={label} active={page === key} onPress={() => navigate(key)} />)}</ScrollView><Button label="SHOW" /><Button label="MENU" /></View>
    <View style={{ height: 42, backgroundColor: '#171B20', borderBottomWidth: 1, borderBottomColor: '#303743', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, gap: 4 }}><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 5 }}>{BANKS.map((item) => <Button key={item} label={item} active={bank === item} onPress={() => setBank(item)} />)}</ScrollView><Button label="LAYERS" /><Button label="CH 1-8" active /><Button label="PREV" /><Button label="GO NEXT" /></View>
    {page === 'mixer' && <>
      <View style={{ height: 202, backgroundColor: '#101318', borderBottomWidth: 1, borderBottomColor: '#343B45', flexDirection: 'row', padding: 7, gap: 6 }}><View style={{ width: 210, backgroundColor: '#1A1F26', borderTopWidth: 4, borderTopColor: '#F0C34E', padding: 10, gap: 8 }}><AppText variant="caption" style={{ color: '#F0C34E', fontFamily: 'Cairo-SemiBold' }}>CH {selectedChannel + 1} • INSPECTOR</AppText><Button label="INPUT / ROUTING" /><Button label="PRE-FADER SENDS" /><Button label="INSERTS" /><View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><AppText variant="caption" style={{ color: '#AEB7C4' }}>TRIM</AppText><AppText variant="caption" style={{ color: '#F0C34E' }}>0.0 dB</AppText></View></View><View style={{ flex: 1, backgroundColor: '#0B0E12', borderTopWidth: 4, borderTopColor: '#68D0C5', padding: 9 }}><AppText variant="caption" style={{ color: '#AEB7C4' }}>RTA / FILTER</AppText><View style={{ flex: 1, flexDirection: 'row', alignItems: 'flex-end', gap: 3 }}>{Array.from({ length: 42 }, (_, i) => <View key={i} style={{ flex: 1, height: `${15 + ((i * 17) % 70)}%`, backgroundColor: i > 31 ? '#F0C34E' : '#68D0C5' }} />)}</View></View><View style={{ flex: 1, backgroundColor: '#0B0E12', borderTopWidth: 4, borderTopColor: '#72AAFF', padding: 9 }}><AppText variant="caption" style={{ color: '#AEB7C4' }}>31-BAND EQ • DRAG IN EQ PAGE</AppText><View style={{ flex: 1, justifyContent: 'center' }}><View style={{ height: 2, backgroundColor: '#72AAFF', transform: [{ rotate: '-3deg' }] }} />{[20, 35, 51, 67, 82].map((left) => <View key={left} style={{ position: 'absolute', left: `${left}%`, top: '48%', width: 12, height: 12, borderRadius: 7, borderWidth: 2, borderColor: '#72AAFF' }} />)}</View></View><View style={{ flex: 1, backgroundColor: '#0B0E12', borderTopWidth: 4, borderTopColor: '#A78BFA', padding: 9 }}><AppText variant="caption" style={{ color: '#AEB7C4' }}>DYNAMICS</AppText><View style={{ flex: 1, justifyContent: 'center' }}><View style={{ height: 2, backgroundColor: '#A78BFA', transform: [{ rotate: '25deg' }] }} /><View style={{ position: 'absolute', left: '50%', top: '45%', width: 12, height: 12, borderRadius: 7, borderWidth: 2, borderColor: '#A78BFA' }} /></View></View></View>
      <View style={{ flex: 1, flexDirection: 'row' }}><ScrollView horizontal showsHorizontalScrollIndicator contentContainerStyle={{ gap: 5, padding: 7, paddingRight: 220 }}>{channels.map((index) => <Strip key={index} index={index} value={state.channelVolumes[index] ?? 0.5} pan={state.channelPans[index] ?? 0} muted={Boolean(state.channelMutes[index])} solo={Boolean(state.channelSolos[index])} meter={meter} selected={selectedChannel === index} onSelect={() => onSelectChannel(index)} onVolume={(next) => { const values = [...state.channelVolumes]; values[index] = next; updateChannel(index, { channelVolumes: values }); }} onToggle={(key) => { const field = key === 'mute' ? 'channelMutes' : 'channelSolos'; const values = [...state[field]]; values[index] = !values[index]; updateChannel(index, { [field]: values } as Partial<MixerState>); }} />)}<Strip index={channels.length} value={volume} pan={0} muted={false} solo={false} meter={meter} selected={false} onSelect={() => undefined} onVolume={onVolume} onToggle={() => undefined} /></ScrollView>
        <View style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: 208, backgroundColor: '#1C2026', borderLeftWidth: 1, borderLeftColor: '#3A424D', padding: 9 }}><View style={{ flexDirection: 'row', justifyContent: 'space-around', marginBottom: 10 }}><Button label="CHAIN" active={inspectorTab === 'CHAIN'} onPress={() => setInspectorTab('CHAIN')} /><Button label="SENDS" active={inspectorTab === 'SENDS'} onPress={() => setInspectorTab('SENDS')} /><Button label="STRIP" active={inspectorTab === 'STRIP'} onPress={() => setInspectorTab('STRIP')} /></View><AppText variant="caption" style={{ color: '#72AAFF', fontFamily: 'Cairo-SemiBold' }}>CH {selectedChannel + 1} • {inspectorTab}</AppText>{['INPUT', 'FILTER', 'GATE', 'EQ', 'DYNAMICS', 'INSERT 1', 'DELAY'].map((item, i) => <View key={item} style={{ marginTop: 7, padding: 10, backgroundColor: '#272D35', borderLeftWidth: 3, borderLeftColor: i < 4 ? '#39D996' : '#667386' }}><AppText variant="caption" style={{ color: '#D9DEE7', fontSize: 10 }}>{item}</AppText><AppText variant="caption" style={{ color: '#7F8A99', fontSize: 8 }}>{i < 4 ? 'ACTIVE • WING MODEL' : 'BYPASS / ADD'}</AppText></View>)}</View>
      </View>
    </>}
    {page !== 'mixer' && <View style={{ minHeight: 430, padding: 18, backgroundColor: '#11151B' }}><AppText variant="title" style={{ color: '#72AAFF' }}>{PAGES.find(([key]) => key === page)?.[1]}</AppText><AppText variant="caption" color="secondary" style={{ marginTop: 6 }}>Sidecar-style workspace connected to the same native JUCE/RNTP session.</AppText><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 18 }}>{['SOURCE PATCH', 'SUBGROUPS', 'FX SENDS', 'MAIN OUT', 'SCENES', 'RECALL SAFE', 'MONITOR EQ', 'TALKBACK', 'AUTOSAVE', 'BENCHMARK'].map((item) => <View key={item} style={{ width: 150, minHeight: 90, padding: 12, backgroundColor: '#1C2026', borderWidth: 1, borderColor: '#3A424D' }}><AppText variant="caption" style={{ color: '#D9DEE7' }}>{item}</AppText><View style={{ height: 5, backgroundColor: '#28303A', marginTop: 12 }}><View style={{ width: `${30 + ((item.length * 7) % 65)}%`, height: 5, backgroundColor: '#39D996' }} /></View></View>)}</View></View>}
  </View>;
}
