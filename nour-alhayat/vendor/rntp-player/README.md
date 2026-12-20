# react-native-track-player

**The premium audio player for React Native.**

Built on the New Architecture with synchronous native calls — background playback, Android Auto, audio caching, preloading, and more.

[![npm version](https://img.shields.io/npm/v/@nour/rntp-player?color=violet)](https://www.npmjs.com/package/@nour/rntp-player)
[![npm downloads](https://img.shields.io/npm/dm/@nour/rntp-player)](https://www.npmjs.com/package/@nour/rntp-player)
[![License](https://img.shields.io/badge/license-Commercial-violet)](./license.txt)

---

## Features

- **Simple TypeScript API** — Clean, minimal API fully typed for React Native developers
- **New Architecture Native** — Built on JSI with TurboModule support, no bridge overhead, no jitter
- **Background Playback** — Audio continues when the app is backgrounded or screen is off
- **Android Auto** — Full support for native car dashboard integration
- **Preloading** — Background buffering of upcoming tracks for gapless-like playback
- **Audio Caching** — Built-in caching to reduce bandwidth and enable offline playback
- **Remote Controls** — Lock screen, notification controls, and headset support out of the box
- **React Hooks** — `usePlaybackState`, `useIsPlaying`, `useProgress`, `useActiveMediaItem`, and more

## Requirements

- React Native **0.76** or later
- **New Architecture** enabled (Fabric + TurboModules), with **bridgeless enabled**

Bridged Fabric and legacy architecture configurations are unsupported. Android
cold-start JavaScript boot uses the app's `ReactHost`, exposed by its `Application`.

## Installation

```sh
npm install @nour/rntp-player
```

Then for iOS:

```sh
cd ios && pod install
```

Android links automatically.

## Quick Start

```ts
import TrackPlayer from '@nour/rntp-player';

// 1. Set up the player (call once at app startup, in the foreground on Android)
await TrackPlayer.setupPlayer({
  contentType: 'music',
  handleAudioBecomingNoisy: true,
  android: { wakeMode: 'network' },
});

// 2. Add tracks and play
await TrackPlayer.setMediaItems([
  {
    url: 'https://example.com/track.mp3',
    title: 'Track Title',
    artist: 'Artist Name',
    artwork: 'https://example.com/artwork.jpg',
  },
]);

TrackPlayer.play();
```

```tsx
// 3. Use hooks in your UI
import { useIsPlaying, useProgress, useActiveMediaItem } from '@nour/rntp-player';

function PlayerUI() {
  const { playing } = useIsPlaying();
  const { position, duration } = useProgress();
  const track = useActiveMediaItem();

  return (/* your player UI */);
}
```

## Documentation

Full documentation, API reference, and guides are available at **[rntp.dev](https://rntp.dev)**.

## V5

V5 is a complete rewrite and is **not backwards-compatible with V4**.

Key improvements in V5:
- Built on JSI — `getProgress()`, `getQueue()`, `isPlaying()` return synchronously
- Full TurboModule and Fabric support
- Rewritten Android and iOS native layers

## License

Free for non-commercial use. **Commercial use requires a license.**

See [license.txt](./license.txt) for details or visit [rntp.dev/pricing](https://rntp.dev/pricing) to purchase a commercial license.

For questions: [team@doublesymmetry.com](mailto:team@doublesymmetry.com)
