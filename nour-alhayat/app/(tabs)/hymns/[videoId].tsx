import { useEffect, useRef, useState } from 'react';
import { Alert, Image, Linking, Platform, Pressable, ScrollView, Share, Text, View, useWindowDimensions } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import TrackPlayer, { Event, RepeatMode } from '@nour/rntp-player';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Video, { VideoRef } from 'react-native-video';
import { AppText } from '@/components/ui/AppText';
import { IconButton } from '@/components/ui/IconButton';
import { useTheme } from '@/providers/ThemeProvider';
import { downloadHymn, downloadHymnMedia, getHymnProxyStreamUrl, getHymnStreamUrl, isHymnDownloaded } from '@/services/hymns/downloader';
import { addToLibrary } from '@/services/storage/hymnsLibrary';
import { addHymnToQueue, getHymnQueue, isHymnLiked, toggleHymnLiked } from '@/services/storage/hymnPreferences';
import { addHymnToPlaylist, getHymnPlaylists } from '@/services/storage/hymnPlaylists';
import { getHymnNavigation } from '@/services/storage/hymnNavigation';
import { alignHymnLyrics, getHymnLyrics } from '@/services/hymns/lyrics';
import { HymnLyrics } from '@/types/lyrics';
import { HymnVideo } from '@/types/hymn';
import { LyricsBottomSheet } from '@/components/player/LyricsBottomSheet';
import { getLocalHymnProgress, pauseLocalHymn, playLocalHymn, resumeLocalHymn, seekLocalHymn, stopLocalHymn } from '@/services/hymns/effectsPlayer';
import { clearHymnPlaybackPosition, loadHymnPlaybackPosition, saveHymnPlaybackPosition } from '@/services/hymns/playbackStore';
import { touchHymnCacheAsset } from '@/services/storage/hymnManifestStore';
import { MIXXX_ANDROID_DOWNLOAD_URL, openHymnInMixxx } from '@/services/hymns/mixxxIntegration';

const VISUAL_MODE_PREFIX = 'hymn-visual-mode:';
const formatTime = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

export default function HymnPlayer() {
  const params = useLocalSearchParams<{ videoId: string; title?: string; localUri?: string }>();
  const videoId = Array.isArray(params.videoId) ? params.videoId[0] : params.videoId;
  const title = Array.isArray(params.title) ? params.title[0] : params.title;
  const passedLocalUri = Array.isArray(params.localUri) ? params.localUri[0] : params.localUri;
  const { theme } = useTheme();
  const { width } = useWindowDimensions();
  const router = useRouter();
  const visualVideoRef = useRef<VideoRef>(null);
  const backgroundCacheRef = useRef<string | null>(null);
  const lastPersistedPositionRef = useRef(0);
  const resumeAtRef = useRef(0);
  const toggleBusyRef = useRef(false);
  // Resolve the signed media URL before handing it to the native player. The
  // proxy endpoint is a streaming response and is not a reliable TrackPlayer
  // source on Android (it can be opened before yt-dlp has produced headers).
  // Mount the stable proxy synchronously. The first render must not wait for
  // navigation, library, or lyrics requests before the native player starts.
  const [sourceUri, setSourceUri] = useState<string | null>(passedLocalUri ?? (videoId ? getHymnProxyStreamUrl(videoId, 'audio') : null));
  const [paused, setPaused] = useState(false);
  const [rate, setRate] = useState(1);
  const [duration, setDuration] = useState(0);
  const [current, setCurrent] = useState(0);
  const [resumeAt, setResumeAt] = useState(0);
  const [downloaded, setDownloaded] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [openingMixxx, setOpeningMixxx] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [visualMode, setVisualMode] = useState<'image' | 'video'>('video');
  const [visualUri, setVisualUri] = useState<string | null>(null);
  const [visualError, setVisualError] = useState<string | null>(null);
  const [liked, setLiked] = useState(false);
  const [queued, setQueued] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<'off' | 'one' | 'all'>('off');
  const [lyrics, setLyrics] = useState<HymnLyrics | null>(null);
  const [lyricsLoading, setLyricsLoading] = useState(false);
  const [lyricsError, setLyricsError] = useState<string | null>(null);
  const [showLyrics, setShowLyrics] = useState(true);
  const [playerTab, setPlayerTab] = useState<'next' | 'lyrics' | 'related'>('next');
  const [navigationItems, setNavigationItems] = useState<HymnVideo[]>([]);
  useEffect(() => {
    if (!sourceUri) return;
    let cancelled = false;
    const localEffects = sourceUri.startsWith('file://') || sourceUri.startsWith('/');
    // Keep one canonical audio clock in both visual modes. The video surface
    // is muted, so changing image/video never pauses the mixer or creates a
    // second competing audio session.
    const start = async () => {
      // Prime the shared native session before RNTP receives the first PCM
      // buffer. This is intentionally fire-and-forget: playback starts at
      // once, while the default/persisted mixer graph is installed in parallel.
      // In video mode the video owns the audible track. RNTP is only started
      // for image mode, preventing a muted/duplicated second audio session.
      if (visualMode === 'video') return;
      if (localEffects) {
        if (videoId) void touchHymnCacheAsset(videoId, 'audio');
        await playLocalHymn(sourceUri, resumeAtRef.current);
      } else {
        TrackPlayer.setupPlayer({});
        TrackPlayer.clear();
        TrackPlayer.setMediaItem({ mediaId: sourceUri, url: sourceUri, title: title ?? 'ترنيمة', artist: 'MyBible', albumTitle: 'الترانيم' });
        TrackPlayer.setPlaybackSpeed(rate);
        if (resumeAtRef.current > 0) TrackPlayer.seekTo(resumeAtRef.current);
        if (!cancelled) { if (paused) TrackPlayer.pause(); else TrackPlayer.play(); }
      }
    };
    void start().catch(() => { if (!cancelled) setStreamError('تعذر تهيئة مشغل الصوت أو المؤثرات'); });
    const timer = setInterval(() => {
      if (visualMode === 'video') return;
      const snapshot = localEffects ? getLocalHymnProgress() : TrackPlayer.getProgress();
      setCurrent(snapshot.position);
      if (videoId) void saveHymnPlaybackPosition(videoId, snapshot.position, snapshot.duration);
      if (snapshot.duration > 0 && duration !== snapshot.duration) { setDuration(snapshot.duration); void loadLyrics(snapshot.duration); }
      if (snapshot.duration > 0 && snapshot.position >= snapshot.duration - 0.3) void playNext();
      const isPlaying = localEffects ? getLocalHymnProgress().playing : TrackPlayer.isPlaying();
      if (isPlaying !== !paused) setPaused(!isPlaying);
    }, 250);
    const stateSub = TrackPlayer.addEventListener(Event.PlaybackStateChanged, (event: any) => { if (visualMode !== 'video' && !localEffects && event.state === 'ended') void playNext(); });
    const errorSub = TrackPlayer.addEventListener(Event.PlaybackError, () => {
      if (!localEffects && videoId && sourceUri !== getHymnProxyStreamUrl(videoId, 'audio')) {
        setSourceUri(getHymnProxyStreamUrl(videoId, 'audio'));
      } else if (!localEffects) {
        setStreamError('تعذر تشغيل مصدر الصوت');
      }
    });
    return () => { cancelled = true; clearInterval(timer); stateSub.remove(); errorSub.remove(); if (visualMode !== 'video') { if (localEffects) void stopLocalHymn(); else void TrackPlayer.pause(); } };
  }, [sourceUri, visualMode]);

  useEffect(() => {
    let active = true;
    let cacheTimer: ReturnType<typeof setTimeout> | null = null;
    (async () => {
      if (!videoId) return;
      const likedNow = await isHymnLiked(videoId);
      const queueNow = await getHymnQueue();
      const navigation = await getHymnNavigation();
      if (active) {
        setLiked(likedNow);
        setQueued(queueNow.some((item) => item.videoId === videoId));
        setNavigationItems(navigation?.items ?? []);
      }
      const [hasVideoFile, hasAudioFile, savedPosition, savedVisualMode] = await Promise.all([isHymnDownloaded(videoId, 'video'), isHymnDownloaded(videoId, 'audio'), loadHymnPlaybackPosition(videoId), AsyncStorage.getItem(`${VISUAL_MODE_PREFIX}${videoId}`)]);
      if (!active) return;
      setDownloaded(hasVideoFile && hasAudioFile);
      if (savedPosition) { resumeAtRef.current = savedPosition.positionSeconds; setResumeAt(resumeAtRef.current); }
      const preferredMode = savedVisualMode === 'image' ? 'image' : 'video';
      setVisualMode(preferredMode);
      if (hasAudioFile) setSourceUri(`${FileSystem.documentDirectory}hymns-audio/${videoId}.mp3`);
      if (hasVideoFile && preferredMode === 'video') setVisualUri(`${FileSystem.documentDirectory}hymns-video/${videoId}.mp4`);
      // لا نبدأ تنزيلًا عند فتح الصفحة؛ التشغيل له الأولوية. يبدأ التخزين بعد ثبوت البث.
      if ((!hasAudioFile || !hasVideoFile) && backgroundCacheRef.current !== videoId) {
        backgroundCacheRef.current = videoId;
        const cacheVideo = { videoId, title: title ?? 'ترنيمة', channelTitle: '', thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`, publishedAt: '' };
        // Playback has priority over caching. Starting two full yt-dlp
        // downloads 250ms after navigation saturated the Railway worker and
        // competed with the first audio stream, which looked like a 10-minute
        // loading screen. Wait for the player to settle, cache audio first,
        // then cache video in a separate request.
        const waitForPlaybackThenCache = () => {
          if (!active) return;
          const progress = TrackPlayer.getProgress();
          // Never compete with first playback. The cache worker starts only
          // after Media3 has actually advanced the audio clock, not merely
          // after an arbitrary timeout.
          if (!TrackPlayer.isPlaying() && progress.position < 1) {
            cacheTimer = setTimeout(waitForPlaybackThenCache, 2500);
            return;
          }
          cacheTimer = setTimeout(() => {
            void downloadHymn(cacheVideo, 'audio')
              .then(() => downloadHymn(cacheVideo, 'video'))
              .then((videoUri) => addToLibrary({ ...cacheVideo, type: 'video', localUri: videoUri, downloadedAt: Date.now() }))
              .catch(() => undefined);
          }, 5000);
        };
        cacheTimer = setTimeout(waitForPlaybackThenCache, 2500);
      }
      if (!hasAudioFile && sourceUri?.startsWith('file://') !== true) {
        setStreamError(null);
        // Put the stable proxy into the player immediately. URL warming and
        // background caching continue in parallel, so the screen never waits
        // for metadata extraction before mounting the player.
        const proxyUri = getHymnProxyStreamUrl(videoId, 'audio');
        if (active) setSourceUri(proxyUri);
      }
      // Start caption lookup as soon as the player opens; duration is only an
      // optional ranking hint and must not block the lyrics request.
      void loadLyrics(0);
    })();
    return () => { active = false; if (cacheTimer) clearTimeout(cacheTimer); };
  }, [passedLocalUri, videoId]);

  useEffect(() => {
    let active = true;
    if (visualMode !== 'video' || !videoId) {
      setVisualUri(null);
      return () => { active = false; };
    }
    if (passedLocalUri && visualMode === 'video') {
      setVisualUri(`${FileSystem.documentDirectory}hymns-video/${videoId}.mp4`);
      return () => { active = false; };
    }
    setVisualError(null);
    // Mount the video proxy immediately; resolving a direct provider URL is a
    // background optimization and no longer delays the first frame.
    const proxyUrl = getHymnProxyStreamUrl(videoId, 'video');
    setVisualUri(proxyUrl);
    return () => { active = false; };
  }, [passedLocalUri, videoId, visualMode]);

  const savePosition = (position: number) => {
    setCurrent(position);
    if (videoId && position > 0 && Math.abs(position - lastPersistedPositionRef.current) >= 2) {
      lastPersistedPositionRef.current = position;
      void saveHymnPlaybackPosition(videoId, position, duration);
    }
  };

  const seekTo = (position: number) => {
    const nextPosition = Math.max(0, Math.min(duration || Number.MAX_SAFE_INTEGER, position));
    savePosition(nextPosition);
    if (visualMode === 'video') visualVideoRef.current?.seek(nextPosition);
    if (sourceUri?.startsWith('file://') || sourceUri?.startsWith('/')) {
      void seekLocalHymn(nextPosition);
    } else {
      TrackPlayer.seekTo(nextPosition);
    }
  };

  const loadLyrics = async (durationSeconds: number) => {
    if (!videoId || lyricsLoading || lyrics) return;
    setLyricsLoading(true);
    setLyricsError(null);
    try {
      // Fast path never waits for Whisper. It uses cached/public captions and
      // lets the player start independently of lyric extraction.
      const result = await getHymnLyrics({ videoId, title: title ?? 'ترنيمة', durationSeconds }, { transcribe: false });
      setLyrics(result);
      if (!result) setLyricsError('لم تُعثر على كلمات موثقة من المصادر');
      setLyricsLoading(false);
      // Show the complete source lyrics immediately. Word timing is a
      // detached enhancement and can never replace the provider text.
      if (result && !result.wordSynced && result.plainLyrics) {
        void alignHymnLyrics({ videoId, title: title ?? 'ترنيمة' }, result).then((aligned) => {
          if (aligned) setLyrics(aligned);
        }).catch(() => undefined);
      }
    } finally { setLyricsLoading(false); }
  };

  const changeVisualMode = () => {
    const next = visualMode === 'image' ? 'video' : 'image';
    resumeAtRef.current = current || resumeAt;
    setVisualError(null);
    requestAnimationFrame(() => visualVideoRef.current?.seek(current || resumeAt));
    if (sourceUri?.startsWith('file://') || sourceUri?.startsWith('/')) void seekLocalHymn(current || resumeAt); else TrackPlayer.seekTo(current || resumeAt);
    if (next === 'video') {
      void TrackPlayer.pause();
    }
    setPaused(false);
    setVisualMode(next);
    if (videoId) void AsyncStorage.setItem(`${VISUAL_MODE_PREFIX}${videoId}`, next);
  };

  const currentVideo = { videoId: videoId ?? '', title: title ?? 'ترنيمة', channelTitle: '', thumbnail: `https://i.ytimg.com/vi/${videoId ?? ''}/hqdefault.jpg`, publishedAt: '' };
  const handleLike = async () => setLiked(await toggleHymnLiked(currentVideo));
  const handleQueue = async () => { await addHymnToQueue(currentVideo); setQueued(true); };
  const handlePlaylist = async () => {
    const playlists = await getHymnPlaylists();
    if (playlists.length === 0) {
      Alert.alert('لا توجد قائمة', 'أنشئ قائمة تشغيل من صفحة مكتبتي أولًا.');
      return;
    }
    Alert.alert('إضافة إلى قائمة تشغيل', 'اختر القائمة التي تريد الحفظ فيها.', [
      ...playlists.slice(0, 5).map((playlist) => ({
        text: playlist.name,
        onPress: () => {
          void addHymnToPlaylist(playlist.id, currentVideo).then(() => Alert.alert('تم الحفظ', `أضيفت إلى ${playlist.name}`));
        },
      })),
      { text: 'إلغاء', style: 'cancel' },
    ]);
  };
  const navigateTo = (item: HymnVideo) => {
    setPaused(true);
    router.replace({ pathname: '/(tabs)/hymns/[videoId]', params: { videoId: item.videoId, title: item.title } });
  };
  const playNext = async () => {
    if (repeat === 'one') {
      if (visualMode === 'video') visualVideoRef.current?.seek(0);
      else if (sourceUri?.startsWith('file://') || sourceUri?.startsWith('/')) void seekLocalHymn(0); else TrackPlayer.seekTo(0);
      setCurrent(0);
      setPaused(false);
      return;
    }
    const queueItems = await getHymnQueue();
    const items = navigationItems.length ? navigationItems : queueItems;
    const index = items.findIndex((item) => item.videoId === videoId);
    if (index < 0 || items.length < 2) { setPaused(true); return; }
    const nextIndex = shuffle ? Math.floor(Math.random() * items.length) : index + 1;
    if (nextIndex >= items.length) {
      if (repeat === 'all') navigateTo(items[0]); else setPaused(true);
      return;
    }
    navigateTo(items[nextIndex]);
  };
  const playPrevious = async () => {
    const queueItems = await getHymnQueue();
    const items = navigationItems.length ? navigationItems : queueItems;
    const index = items.findIndex((item) => item.videoId === videoId);
    if (index < 0 || items.length < 2) return;
    if (current > 5) { seekTo(0); return; }
    const previousIndex = index - 1 < 0 ? (repeat === 'all' ? items.length - 1 : 0) : index - 1;
    navigateTo(items[previousIndex]);
  };
  const cycleRepeat = () => setRepeat((value) => { const next = value === 'off' ? 'all' : value === 'all' ? 'one' : 'off'; TrackPlayer.setRepeatMode(next === 'one' ? RepeatMode.One : next === 'all' ? RepeatMode.All : RepeatMode.Off); return next; });

  const handleDownload = async () => {
    if (!videoId || downloaded || downloading) return;
    setDownloading(true);
    setDownloadProgress(0);
    try {
      const video = { videoId, title: title ?? 'ترنيمة', channelTitle: '', thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`, publishedAt: '' };
      const media = await downloadHymnMedia(video, (progress) => setDownloadProgress(progress));
      await addToLibrary({ ...video, type: 'video', localUri: media.videoUri, downloadedAt: Date.now() });
      setDownloaded(true); setSourceUri(media.audioUri); setVisualUri(media.videoUri); setVisualMode('video'); setPaused(false);
    } catch (error) { Alert.alert('فشل التنزيل', error instanceof Error ? error.message : 'تعذر تنزيل الترنيمة'); }
    finally { setDownloading(false); }
  };

  const handleOpenMixxx = async () => {
    if (!videoId || openingMixxx) return;
    if (Platform.OS !== 'android') {
      Alert.alert('Mixxx متاح على Android', 'زر ميكسر يفتح تطبيق Mixxx Android فقط.');
      return;
    }
    setOpeningMixxx(true);
    try {
      const result = await openHymnInMixxx({ videoId, title: title ?? 'ترنيمة', channelTitle: '', thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`, publishedAt: '' });
      if (!result.opened) {
        Alert.alert('Mixxx غير مثبت', 'ثبّت Mixxx Android ثم أعد المحاولة. سيتم نقل ملف MP3 فقط عند فتحه.', [
          { text: 'تنزيل Mixxx', onPress: () => { void Linking.openURL(MIXXX_ANDROID_DOWNLOAD_URL); } },
          { text: 'إلغاء', style: 'cancel' },
        ]);
      }
    } catch (error) {
      Alert.alert('تعذر فتح Mixxx', error instanceof Error ? error.message : 'تحقق من تثبيت Mixxx Android واتصال الإنترنت.');
    } finally { setOpeningMixxx(false); }
  };

  if (!videoId || (!sourceUri && !streamError)) return <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }}><AppText style={{ padding: 24 }}>جارٍ التحميل...</AppText></SafeAreaView>;
  if (streamError) return <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background, justifyContent: 'center', padding: 24 }}><AppText variant="title" align="center">تعذر تشغيل الترنيمة</AppText><AppText variant="bodySmall" color="secondary" align="center" style={{ marginTop: 12 }}>{streamError}</AppText><Pressable onPress={() => { setStreamError(null); setSourceUri(null); void getHymnStreamUrl(videoId).then(setSourceUri).catch((cause) => setStreamError(cause instanceof Error ? cause.message : 'تعذر تشغيل الترنيمة')); }} style={{ alignSelf: 'center', marginTop: 20, paddingHorizontal: 20, paddingVertical: 12, backgroundColor: theme.colors.primary, borderRadius: theme.radius.md }}><AppText style={{ color: theme.colors.surface }}>إعادة المحاولة</AppText></Pressable></SafeAreaView>;
  const rates = [1, 1.25, 1.5, 2, 0.75];
  const contentWidth = Math.min(Math.max(width - 24, 320), 720);
  return <SafeAreaView style={{ flex: 1, backgroundColor: '#000' }} edges={['top']}>
    <View style={{ flexDirection: 'row-reverse', alignSelf: 'center', marginTop: 10, marginBottom: 8, padding: 4, borderRadius: 22, backgroundColor: '#242424' }}>
      <Pressable accessibilityRole="button" accessibilityState={{ selected: visualMode === 'video' }} onPress={() => { if (visualMode !== 'video') changeVisualMode(); }} style={{ minWidth: 92, paddingHorizontal: 18, paddingVertical: 8, borderRadius: 18, alignItems: 'center', backgroundColor: visualMode === 'video' ? '#FF0033' : 'transparent' }}>
        <AppText variant="caption" style={{ color: '#FFF', fontFamily: 'Cairo-SemiBold' }}>فيديو</AppText>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityState={{ selected: visualMode === 'image' }} onPress={() => { if (visualMode !== 'image') changeVisualMode(); }} style={{ minWidth: 92, paddingHorizontal: 18, paddingVertical: 8, borderRadius: 18, alignItems: 'center', backgroundColor: visualMode === 'image' ? '#FF0033' : 'transparent' }}>
        <AppText variant="caption" style={{ color: '#FFF', fontFamily: 'Cairo-SemiBold' }}>صورة</AppText>
      </Pressable>
    </View>
    <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', width: '100%' }}>
      <View style={{ position: 'relative', width: '100%' }}>
        {visualMode === 'video' && visualUri && !visualError ? <Video key={visualUri} ref={visualVideoRef} source={{ uri: visualUri }} style={{ width: '100%', aspectRatio: 16 / 9 }} paused={paused} muted={false} rate={rate} resizeMode="contain" progressUpdateInterval={500} onLoad={({ duration: loadedDuration }) => { if (videoId && visualUri.startsWith('file://')) void touchHymnCacheAsset(videoId, 'video'); if (!duration) setDuration(loadedDuration); void loadLyrics(loadedDuration); const position = Math.max(current, resumeAt); if (position > 0) { visualVideoRef.current?.seek(position); setCurrent(position); } }} onProgress={({ currentTime }) => { setCurrent(currentTime); if (videoId && Math.abs(currentTime - lastPersistedPositionRef.current) >= 2) { lastPersistedPositionRef.current = currentTime; void saveHymnPlaybackPosition(videoId, currentTime, duration); } }} onEnd={() => { if (videoId) void clearHymnPlaybackPosition(videoId); void playNext(); }} onError={() => { setVisualError('تعذر تشغيل الفيديو؛ تم الرجوع لصورة الغلاف'); setVisualMode('image'); setPaused(false); }} /> : <Image source={{ uri: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` }} style={{ width: '100%', aspectRatio: 16 / 9 }} resizeMode="contain" />}
        {visualMode === 'video' && visualUri && !visualError && <Pressable accessibilityRole="button" accessibilityLabel="ملء الشاشة" onPress={() => { visualVideoRef.current?.presentFullscreenPlayer(); }} style={{ position: 'absolute', right: 12, bottom: 12, backgroundColor: 'rgba(0,0,0,.65)', borderRadius: 20, paddingHorizontal: 12, paddingVertical: 8 }}><AppText variant="caption" style={{ color: '#FFF' }}>ملء الشاشة</AppText></Pressable>}
      </View>
    </View>
    <View style={{ width: contentWidth, maxWidth: '100%', alignSelf: 'center', padding: 16, paddingTop: 10, backgroundColor: '#000' }}>
      <AppText variant="body" style={{ color: '#FFF', fontFamily: 'Cairo-SemiBold', marginBottom: 12 }} numberOfLines={2}>{title ?? 'ترنيمة'}</AppText>
      <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-around', alignItems: 'center', marginBottom: 10 }}>
        <IconButton name={liked ? 'heart' : 'heart-outline'} color={liked ? '#FF0033' : '#FFF'} onPress={() => { void handleLike(); }} />
        <IconButton name="download-outline" color="#FFF" onPress={handleDownload} />
        <Pressable accessibilityRole="button" accessibilityLabel="فتح في Mixxx" disabled={openingMixxx} onPress={() => { void handleOpenMixxx(); }} style={{ alignItems: 'center', opacity: openingMixxx ? 0.55 : 1 }}><Ionicons name="disc-outline" size={22} color="#FFF" /><AppText variant="caption" style={{ color: '#FFF', marginTop: 2 }}>{openingMixxx ? '...' : 'ميكسر'}</AppText></Pressable>
        <IconButton name="share-social-outline" color="#FFF" onPress={() => { void Share.share({ message: `استمع إلى ${title ?? 'هذه الترنيمة'}` }); }} />
        <IconButton name="list-outline" color="#FFF" onPress={() => { void handleQueue(); }} />
        <IconButton name="chatbubble-ellipses-outline" color={playerTab === 'lyrics' ? '#FF0033' : '#FFF'} onPress={() => { setPlayerTab('lyrics'); setShowLyrics(true); void loadLyrics(duration); }} />
      </View>
      <View style={{ height: 4, backgroundColor: '#333', borderRadius: 2, marginBottom: 8 }}><View style={{ height: 4, width: `${duration ? Math.min(100, (current / duration) * 100) : 0}%`, backgroundColor: theme.colors.primary, borderRadius: 2 }} /></View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 }}><AppText variant="caption" style={{ color: '#AAA' }}>{formatTime(current)}</AppText><AppText variant="caption" style={{ color: '#AAA' }}>{formatTime(duration)}</AppText></View>
      <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 28, paddingVertical: 5 }}>
        <IconButton name="play-skip-back" color="#FFF" onPress={() => { void playPrevious(); }} />
        <IconButton name="play-back" color="#FFF" onPress={() => seekTo(current - 10)} />
        <IconButton name={paused ? 'play' : 'pause'} size={48} color="#FFF" onPress={() => {
          // Read the native player state instead of the React render state.
          // The progress timer can be one frame behind and previously caused
          // a single tap to dispatch pause and play back-to-back.
          if (toggleBusyRef.current) return;
          toggleBusyRef.current = true;
          const local = sourceUri?.startsWith('file://') || sourceUri?.startsWith('/');
          const currentlyPlaying = local ? getLocalHymnProgress().playing : TrackPlayer.isPlaying();
          const nextPaused = currentlyPlaying;
          setPaused(nextPaused);
          const command = nextPaused
            ? (local ? pauseLocalHymn() : Promise.resolve(TrackPlayer.pause()))
            : (local ? resumeLocalHymn() : Promise.resolve(TrackPlayer.play()));
          void Promise.resolve(command).finally(() => {
            setTimeout(() => { toggleBusyRef.current = false; }, 180);
          });
        }} />
        <IconButton name="play-forward" color="#FFF" onPress={() => seekTo(current + 10)} />
        <IconButton name="play-skip-forward" color="#FFF" onPress={() => { void playNext(); }} />
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center', borderTopWidth: 1, borderBottomWidth: 1, borderColor: '#292623', paddingVertical: 8, marginTop: 8 }}>
        <IconButton name="shuffle" color={shuffle ? theme.colors.primary : '#FFF'} onPress={() => setShuffle((value) => !value)} />
        <IconButton name="repeat" color={repeat !== 'off' ? theme.colors.primary : '#FFF'} onPress={cycleRepeat} />
        <Pressable accessibilityRole="button" accessibilityLabel="سرعة التشغيل" onPress={() => { const next = rates[(rates.indexOf(rate) + 1) % rates.length]; setRate(next); TrackPlayer.setPlaybackSpeed(next); }} style={{ padding: 8 }}><AppText variant="caption" style={{ color: '#FFF', fontFamily: 'Cairo-SemiBold' }}>{rate}x</AppText></Pressable>
        <IconButton name={liked ? 'heart' : 'heart-outline'} color={liked ? theme.colors.danger : '#FFF'} onPress={() => { void handleLike(); }} />
        <IconButton name={queued ? 'checkmark-circle' : 'list-outline'} color={queued ? theme.colors.success : '#FFF'} onPress={() => { void handleQueue(); }} />
      </View>
      <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-around', borderBottomWidth: 1, borderBottomColor: '#292623', marginTop: 12 }}>
        {([['next', 'التالي'], ['lyrics', 'الكلمات'], ['related', 'ذات صلة']] as const).map(([value, label]) => <Pressable key={value} onPress={() => { setPlayerTab(value); if (value === 'lyrics') setShowLyrics(true); }} style={{ paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: 2, borderBottomColor: playerTab === value ? '#FF0033' : 'transparent' }}><AppText variant="caption" style={{ color: playerTab === value ? '#FFF' : '#999', fontFamily: 'Cairo-SemiBold' }}>{label}</AppText></Pressable>)}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ alignItems: 'center', gap: 18, paddingVertical: 10 }}>
        <Pressable onPress={() => setShowLyrics((value) => !value)}><AppText variant="caption" style={{ color: theme.colors.primary }}>{showLyrics ? 'إخفاء الكلمات' : 'عرض الكلمات'}</AppText></Pressable>
        <Pressable onPress={() => { void handlePlaylist(); }}><AppText variant="caption" style={{ color: '#FFF' }}>حفظ في قائمة</AppText></Pressable>
        <Pressable onPress={handleDownload}><AppText variant="caption" style={{ color: downloaded ? theme.colors.success : '#FFF' }}>{downloaded ? 'تم الحفظ' : 'تنزيل'}</AppText></Pressable>
        <Pressable onPress={() => router.back()}><AppText variant="caption" style={{ color: '#FFF' }}>رجوع</AppText></Pressable>
      </ScrollView>
      {playerTab === 'lyrics' && <LyricsBottomSheet visible={showLyrics} title="الكلمات المتزامنة" onClose={() => setShowLyrics(false)}><LyricsPanel lyrics={lyrics} currentMs={current * 1000} loading={lyricsLoading} error={lyricsError} onRetry={() => { void loadLyrics(duration); }} theme={theme} /></LyricsBottomSheet>}
      <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8 }}><AppText variant="caption" style={{ color: '#AAA', textAlign: 'center', marginTop: 6 }}>{visualMode === 'video' && !visualError ? 'وضع الفيديو — الصوت يعمل بالخلفية' : visualError ? 'تعذر الفيديو؛ يتم عرض صورة الغلاف' : 'وضع الصورة — الصوت يعمل بالخلفية'}</AppText></View>
      <AppText variant="caption" style={{ color: '#777', textAlign: 'center', marginTop: 8 }}>YouTube</AppText>
      {downloading && <AppText variant="caption" style={{ color: '#AAA', textAlign: 'center', marginTop: 8 }}>جارٍ تنزيل الصوت والفيديو {Math.round(downloadProgress * 100)}%...</AppText>}
    </View>
  </SafeAreaView>;
}

function LyricsPanel({ lyrics, currentMs, loading, error, onRetry, theme }: { lyrics: HymnLyrics | null; currentMs: number; loading: boolean; error: string | null; onRetry: () => void; theme: ReturnType<typeof useTheme>['theme'] }) {
  if (loading) return <View style={{ width: '100%', maxHeight: 150, padding: 16 }}><AppText variant="caption" style={{ color: '#AAA', textAlign: 'center' }}>جارٍ تحميل الكلمات المتزامنة...</AppText></View>;
  if (!lyrics) return <View style={{ width: '100%', maxHeight: 180, padding: 16, alignItems: 'center' }}><AppText variant="caption" style={{ color: error ? '#FF9B9B' : '#AAA', textAlign: 'center' }}>{error ?? 'يتم استخراج كلمات الترنيمة تلقائيًا من الترجمة والصوت...'}</AppText>{error && <Pressable onPress={onRetry} style={{ marginTop: 10, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 8, backgroundColor: '#FF0033' }}><AppText variant="caption" style={{ color: '#FFF' }}>إعادة المحاولة</AppText></Pressable>}</View>;
  if (lyrics.instrumental) return <View style={{ width: '100%', maxHeight: 150, padding: 16 }}><AppText variant="caption" style={{ color: '#AAA', textAlign: 'center' }}>موسيقى فقط</AppText></View>;
  if (!lyrics.lines.length && lyrics.plainLyrics) return <ScrollView style={{ width: '100%', maxHeight: 170 }} contentContainerStyle={{ paddingHorizontal: 20, paddingVertical: 8 }}><AppText variant="bodySmall" align="center" style={{ color: '#FFF', lineHeight: 28 }}>{lyrics.plainLyrics}</AppText><AppText variant="caption" align="center" style={{ color: '#888', marginTop: 8 }}>كلمات غير متزامنة</AppText></ScrollView>;
  const activeIndex = lyrics.lines.reduce((index, line, candidate) => line.startMs <= currentMs ? candidate : index, 0);
  return <ScrollView style={{ width: '100%', maxHeight: 260 }} contentContainerStyle={{ paddingHorizontal: 20, paddingVertical: 8 }} showsVerticalScrollIndicator={false}>{lyrics.lines.map((line, index) => <View key={`${line.startMs}-${index}`} style={{ width: '100%', marginVertical: 5, opacity: index === activeIndex ? 1 : 0.48 }}>{line.words?.length && lyrics.wordSynced ? <AppText variant="bodySmall" align="center" style={{ color: '#FFF', fontFamily: 'Cairo-SemiBold', lineHeight: 30 }}>{line.words.map((word, wordIndex) => <Text key={`${word.startMs}-${wordIndex}`} style={{ color: word.startMs <= currentMs ? theme.colors.primary : '#FFF', fontFamily: 'Cairo-SemiBold' }}>{word.text}{wordIndex < line.words!.length - 1 ? ' ' : ''}</Text>)}</AppText> : <AppText variant="bodySmall" align="center" style={{ color: index === activeIndex ? theme.colors.primary : '#FFF', fontFamily: 'Cairo-SemiBold', lineHeight: 30 }}>{line.text}</AppText>}</View>)}</ScrollView>;
}
