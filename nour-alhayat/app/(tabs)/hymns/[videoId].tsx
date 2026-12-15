import { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Video, { VideoRef } from 'react-native-video';
import { AppText } from '@/components/ui/AppText';
import { IconButton } from '@/components/ui/IconButton';
import { useTheme } from '@/providers/ThemeProvider';
import { downloadHymn, getHymnStreamUrl, isHymnDownloaded } from '@/services/hymns/downloader';
import { addToLibrary } from '@/services/storage/hymnsLibrary';

const POSITION_PREFIX = 'hymn-position:';
const formatTime = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

export default function HymnPlayer() {
  const params = useLocalSearchParams<{ videoId: string; title?: string; localUri?: string }>();
  const videoId = Array.isArray(params.videoId) ? params.videoId[0] : params.videoId;
  const title = Array.isArray(params.title) ? params.title[0] : params.title;
  const passedLocalUri = Array.isArray(params.localUri) ? params.localUri[0] : params.localUri;
  const { theme } = useTheme();
  const router = useRouter();
  const videoRef = useRef<VideoRef>(null);
  const [sourceUri, setSourceUri] = useState<string | null>(passedLocalUri ?? null);
  const [paused, setPaused] = useState(false);
  const [rate, setRate] = useState(1);
  const [duration, setDuration] = useState(0);
  const [current, setCurrent] = useState(0);
  const [resumeAt, setResumeAt] = useState(0);
  const [downloaded, setDownloaded] = useState(false);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      if (!videoId) return;
      const [hasFile, savedPosition] = await Promise.all([isHymnDownloaded(videoId, 'video'), AsyncStorage.getItem(`${POSITION_PREFIX}${videoId}`)]);
      if (!active) return;
      setDownloaded(hasFile);
      if (savedPosition) setResumeAt(Number(savedPosition));
      if (!passedLocalUri && hasFile) setSourceUri(`${FileSystem.documentDirectory}hymns-video/${videoId}.mp4`);
      if (!passedLocalUri && !hasFile) {
        try { setSourceUri(await getHymnStreamUrl(videoId)); }
        catch { setSourceUri(`https://www.youtube.com/embed/${videoId}?autoplay=1`); }
      }
    })();
    return () => { active = false; };
  }, [passedLocalUri, videoId]);

  const savePosition = (position: number) => {
    setCurrent(position);
    if (videoId && position > 0) void AsyncStorage.setItem(`${POSITION_PREFIX}${videoId}`, String(position));
  };

  const handleDownload = async () => {
    if (!videoId || downloaded || downloading) return;
    setDownloading(true);
    try {
      const video = { videoId, title: title ?? 'ترنيمة', channelTitle: '', thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`, publishedAt: '' };
      const uri = await downloadHymn(video, 'video');
      await addToLibrary({ ...video, type: 'video', localUri: uri, downloadedAt: Date.now() });
      setDownloaded(true); setSourceUri(uri); setPaused(false);
    } catch (error) { Alert.alert('فشل التنزيل', error instanceof Error ? error.message : 'تعذر تنزيل الترنيمة'); }
    finally { setDownloading(false); }
  };

  if (!videoId || !sourceUri) return <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }}><AppText style={{ padding: 24 }}>جارٍ التحميل...</AppText></SafeAreaView>;
  const rates = [1, 1.25, 1.5, 2, 0.75];
  return <SafeAreaView style={{ flex: 1, backgroundColor: '#000' }} edges={['top']}>
    <View style={{ flex: 1, justifyContent: 'center' }}><Video key={sourceUri} ref={videoRef} source={{ uri: sourceUri }} style={{ width: '100%', aspectRatio: 16 / 9 }} paused={paused} rate={rate} resizeMode="contain" onLoad={(data) => { setDuration(data.duration); if (resumeAt > 0) videoRef.current?.seek(resumeAt); }} onProgress={(data) => savePosition(data.currentTime)} onEnd={() => { setPaused(true); void AsyncStorage.removeItem(`${POSITION_PREFIX}${videoId}`); }} playInBackground={false} fullscreenOrientation="landscape" /></View>
    <View style={{ padding: 16, backgroundColor: '#000' }}>
      <AppText variant="body" style={{ color: '#FFF', fontFamily: 'Cairo-SemiBold', marginBottom: 12 }} numberOfLines={2}>{title ?? 'ترنيمة'}</AppText>
      <View style={{ height: 4, backgroundColor: '#333', borderRadius: 2, marginBottom: 8 }}><View style={{ height: 4, width: `${duration ? Math.min(100, (current / duration) * 100) : 0}%`, backgroundColor: theme.colors.primary, borderRadius: 2 }} /></View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 }}><AppText variant="caption" style={{ color: '#AAA' }}>{formatTime(current)}</AppText><AppText variant="caption" style={{ color: '#AAA' }}>{formatTime(duration)}</AppText></View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center' }}>
        <IconButton name="play-back" color="#FFF" onPress={() => videoRef.current?.seek(Math.max(0, current - 10))} /><IconButton name={paused ? 'play' : 'pause'} size={40} color="#FFF" onPress={() => setPaused((value) => !value)} /><IconButton name="play-forward" color="#FFF" onPress={() => videoRef.current?.seek(Math.min(duration, current + 10))} />
        <Pressable accessibilityRole="button" accessibilityLabel="سرعة التشغيل" onPress={() => setRate(rates[(rates.indexOf(rate) + 1) % rates.length])} style={{ padding: 8 }}><AppText variant="caption" style={{ color: '#FFF', fontFamily: 'Cairo-SemiBold' }}>{rate}x</AppText></Pressable>
        <IconButton name="expand" color="#FFF" onPress={() => videoRef.current?.presentFullscreenPlayer()} /><IconButton name={downloaded ? 'checkmark-circle' : 'download-outline'} color={downloaded ? theme.colors.success : '#FFF'} onPress={handleDownload} /><IconButton name="chevron-forward" color="#FFF" onPress={() => router.back()} />
      </View>
      {downloading && <AppText variant="caption" style={{ color: '#AAA', textAlign: 'center', marginTop: 8 }}>جارٍ تنزيل الترنيمة...</AppText>}
    </View>
  </SafeAreaView>;
}
