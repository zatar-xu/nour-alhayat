import { useEffect, useRef, useState } from 'react';
import { Image, Pressable, SafeAreaView, ScrollView, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { AppText } from '@/components/ui/AppText';
import { useTheme } from '@/providers/ThemeProvider';
import { getHymnProxyStreamUrl, getHymnStreamUrl, getHymnVideoDirectStreamUrl } from '@/services/hymns/downloader';
import { alignHymnLyrics, getHymnLyrics } from '@/services/hymns/lyrics';
import { getHymnNavigation } from '@/services/storage/hymnNavigation';
import { cacheHymnMedia, getCachedHymnMediaUrl } from '@/services/web/pwaStorage';
import type { HymnLyrics } from '@/types/lyrics';
import type { HymnVideo } from '@/types/hymn';

const formatTime = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

export default function WebHymnPlayer() {
  const { theme } = useTheme(); const router = useRouter();
  const params = useLocalSearchParams<{ videoId: string; title?: string }>();
  const videoId = Array.isArray(params.videoId) ? params.videoId[0] : params.videoId;
  const title = Array.isArray(params.title) ? params.title[0] : params.title;
  const audio = useRef<HTMLAudioElement | null>(null); const video = useRef<HTMLVideoElement | null>(null);
  const [audioUri, setAudioUri] = useState<string | null>(null); const [videoUri, setVideoUri] = useState<string | null>(null);
  const [visualMode, setVisualMode] = useState<'image' | 'video'>('video'); const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false); const [rate, setRate] = useState(1); const [current, setCurrent] = useState(0); const [duration, setDuration] = useState(0);
  const [lyrics, setLyrics] = useState<HymnLyrics | null>(null); const [lyricsLoading, setLyricsLoading] = useState(true); const [nextItem, setNextItem] = useState<HymnVideo | null>(null);

  useEffect(() => { let cancelled = false; if (!videoId) return undefined; setError(null); void (async () => {
    const cachedAudio = await getCachedHymnMediaUrl(videoId, 'audio'); const url = cachedAudio ?? await getHymnStreamUrl(videoId); if (cancelled) return;
    setAudioUri(url); if (!cachedAudio) void cacheHymnMedia(videoId, 'audio', url);
    const cachedVideo = await getCachedHymnMediaUrl(videoId, 'video');
    if (cachedVideo) setVideoUri(cachedVideo); else { const direct = await getHymnVideoDirectStreamUrl(videoId).catch(() => getHymnProxyStreamUrl(videoId, 'video')); if (!cancelled) { setVideoUri(direct); void cacheHymnMedia(videoId, 'video', direct); } }
    const navigation = await getHymnNavigation(); const index = navigation?.items?.findIndex((item) => item.videoId === videoId) ?? -1; if (index >= 0 && navigation?.items?.[index + 1]) setNextItem(navigation.items[index + 1]);
  })().catch((cause) => { if (!cancelled) setError(cause instanceof Error ? cause.message : 'تعذر تشغيل الترنيمة'); }); return () => { cancelled = true; audio.current?.pause(); video.current?.pause(); }; }, [videoId]);

  useEffect(() => { if (!videoId) return; setLyricsLoading(true); void getHymnLyrics({ videoId, title: title ?? 'ترنيمة', artist: 'Christian Hymn' }, { transcribe: false }).then((result) => { setLyrics(result); if (result && !result.wordSynced) void alignHymnLyrics({ videoId, title: title ?? 'ترنيمة' }, result).then((aligned) => aligned && setLyrics(aligned)); }).finally(() => setLyricsLoading(false)); }, [videoId, title]);
  const toggle = () => { if (!audio.current) return; if (audio.current.paused) void audio.current.play(); else audio.current.pause(); };
  const seek = (amount: number) => { if (audio.current) audio.current.currentTime = Math.max(0, Math.min(audio.current.duration || Number.MAX_SAFE_INTEGER, amount)); };
  const setPlaybackRate = (value: number) => { setRate(value); if (audio.current) audio.current.playbackRate = value; if (video.current) video.current.playbackRate = value; };
  const goNext = () => { if (nextItem) router.replace({ pathname: '/(tabs)/hymns/[videoId]', params: { videoId: nextItem.videoId, title: nextItem.title } }); };
  if (error) return <SafeAreaView style={{ flex: 1, backgroundColor: '#000', justifyContent: 'center', alignItems: 'center', padding: 24 }}><AppText variant="title" style={{ color: '#FFF' }}>تعذر تشغيل الترنيمة</AppText><AppText variant="bodySmall" style={{ color: '#AAA', marginTop: 12, textAlign: 'center' }}>{error}</AppText><Pressable onPress={() => router.back()} style={{ marginTop: 20, padding: 14, borderRadius: 12, backgroundColor: theme.colors.primary }}><AppText style={{ color: '#FFF' }}>رجوع</AppText></Pressable></SafeAreaView>;
  const activeIndex = lyrics?.lines.reduce((index, line, candidate) => line.startMs <= current * 1000 ? candidate : index, 0) ?? -1;
  return <SafeAreaView style={{ flex: 1, backgroundColor: '#000' }}><ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
    <View style={{ width: '100%', aspectRatio: 16 / 9, backgroundColor: '#111', justifyContent: 'center' }}>{visualMode === 'video' && videoUri ? <video ref={video} src={videoUri} muted controls playsInline style={{ width: '100%', height: '100%', objectFit: 'contain' }} onLoadedMetadata={(event) => setDuration(event.currentTarget.duration)} onTimeUpdate={(event) => { const value = event.currentTarget.currentTime; setCurrent(value); if (audio.current && Math.abs(audio.current.currentTime - value) > 1.2) audio.current.currentTime = value; }} /> : <Image source={{ uri: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` }} style={{ width: '100%', height: '100%' }} resizeMode="contain" />}</View>
    <View style={{ padding: 20 }}><AppText variant="title" style={{ color: '#FFF' }}>{title ?? 'ترنيمة'}</AppText><AppText variant="caption" style={{ color: '#888', marginTop: 4 }}>نور الحياة • الصوت والكاش يعملان معًا</AppText>
      <audio ref={(element) => { audio.current = element; }} src={audioUri ?? undefined} preload="auto" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onLoadedMetadata={(event) => setDuration(event.currentTarget.duration)} onTimeUpdate={(event) => setCurrent(event.currentTarget.currentTime)} onEnded={goNext} style={{ display: 'none' }} />
      <View style={{ height: 5, backgroundColor: '#333', marginTop: 18, borderRadius: 4 }}><View style={{ height: 5, width: `${duration ? (current / duration) * 100 : 0}%`, backgroundColor: '#FF0033', borderRadius: 4 }} /></View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}><AppText variant="caption" style={{ color: '#AAA' }}>{formatTime(current)}</AppText><AppText variant="caption" style={{ color: '#AAA' }}>{formatTime(duration)}</AppText></View>
      <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 22, marginTop: 18 }}><Pressable onPress={() => seek(current - 10)}><AppText style={{ color: '#FFF', fontSize: 20 }}>↶10</AppText></Pressable><Pressable onPress={toggle} style={{ width: 58, height: 58, borderRadius: 29, backgroundColor: '#FFF', alignItems: 'center', justifyContent: 'center' }}><AppText style={{ color: '#000', fontSize: 24 }}>{playing ? 'Ⅱ' : '▶'}</AppText></Pressable><Pressable onPress={() => seek(current + 10)}><AppText style={{ color: '#FFF', fontSize: 20 }}>10↷</AppText></Pressable><Pressable onPress={() => setPlaybackRate(rate >= 2 ? 0.75 : rate + 0.25)}><AppText style={{ color: '#FFF' }}>{rate}x</AppText></Pressable><Pressable onPress={goNext}><AppText style={{ color: nextItem ? '#FFF' : '#555', fontSize: 20 }}>⏭</AppText></Pressable></View>
      <View style={{ flexDirection: 'row-reverse', justifyContent: 'center', gap: 10, marginTop: 18 }}><Pressable onPress={() => setVisualMode(visualMode === 'video' ? 'image' : 'video')} style={{ padding: 10, borderRadius: 9, backgroundColor: '#222' }}><AppText style={{ color: '#FFF' }}>{visualMode === 'video' ? 'عرض الصورة' : 'عرض الفيديو'}</AppText></Pressable><Pressable onPress={() => router.back()} style={{ padding: 10 }}><AppText style={{ color: '#AAA' }}>رجوع</AppText></Pressable></View>
      <View style={{ marginTop: 22, borderTopWidth: 1, borderTopColor: '#222', paddingTop: 14 }}><AppText variant="body" style={{ color: '#FFF', marginBottom: 8 }}>الكلمات</AppText>{lyricsLoading ? <AppText variant="caption" style={{ color: '#999' }}>جارٍ تحميل الكلمات من المصادر...</AppText> : !lyrics ? <AppText variant="caption" style={{ color: '#999' }}>لم تُعثر على كلمات موثقة.</AppText> : <View>{lyrics.lines.map((line, index) => <View key={`${line.startMs}-${index}`} style={{ marginVertical: 4, opacity: index === activeIndex ? 1 : 0.5 }}>{line.words?.length && lyrics.wordSynced ? <AppText align="center" style={{ color: '#FFF', lineHeight: 28 }}>{line.words.map((word, wordIndex) => <Text key={`${word.startMs}-${wordIndex}`} style={{ color: word.startMs <= current * 1000 ? theme.colors.primary : '#FFF' }}>{word.text}{wordIndex < line.words!.length - 1 ? ' ' : ''}</Text>)}</AppText> : <AppText align="center" style={{ color: index === activeIndex ? theme.colors.primary : '#FFF', lineHeight: 28 }}>{line.text}</AppText>}</View>)}</View>}</View>
    </View>
  </ScrollView></SafeAreaView>;
}
