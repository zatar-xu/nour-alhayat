import { Platform } from 'react-native';

let started = false;

/**
 * Initialise the optional native transport after the UI is mounted.
 *
 * This is deliberately lazy: TurboModuleRegistry.getEnforcing() runs while
 * importing @nour/rntp-player.  A native module problem must not prevent the
 * Bible and Agpeya screens from rendering or turn into a process-level cold
 * start crash.  Audio screens still initialise the player on demand.
 */
export async function bootstrapAudioSession(): Promise<void> {
  if (Platform.OS === 'web' || started) return;
  started = true;

  try {
    const { default: TrackPlayer } = await import('@nour/rntp-player');
    TrackPlayer.registerPlaybackSession(() => {
      try {
        TrackPlayer.setupPlayer({
          contentType: 'music',
          handleAudioBecomingNoisy: true,
          android: {
            wakeMode: 'local',
            taskRemovedBehavior: 'continue',
          },
        });
      } catch (error) {
        console.warn('[MyBible] audio setup deferred:', error);
      }
    });
  } catch (error) {
    // Audio is an optional subsystem at startup.  Keep the text/offline app
    // usable and let an audio screen retry its own initialisation later.
    console.warn('[MyBible] native audio unavailable at startup:', error);
  }
}
