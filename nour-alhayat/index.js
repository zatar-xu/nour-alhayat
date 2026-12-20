// Headless-safe audio bootstrap. This file must stay free of UI imports so
// Android can keep the media session alive after the Activity is backgrounded.
const TrackPlayer = require('@nour/rntp-player').default;

TrackPlayer.registerPlaybackSession(() => {
  TrackPlayer.setupPlayer({
    contentType: 'music',
    handleAudioBecomingNoisy: true,
    android: {
      wakeMode: 'network',
      taskRemovedBehavior: 'continue',
    },
  });
});

require('expo-router/entry');
