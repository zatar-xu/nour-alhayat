# Project audit — Nour Al-Hayat audio architecture

Date: 2026-12-20

## Executive result

The app is an Expo SDK 58 / React Native 0.88.2 application using the New
Architecture. The existing playback contract is owned by `@rntp/player` and
the hymn A/B remix path is owned by `react-native-audio-effects`. There is no
JUCE module, C++ DSP target, or PCM bridge in the repository today.

The first safe JUCE milestone is a shared, headless C++ DSP/session core with
an Expo native-module adapter. It must not claim to process arbitrary
`@rntp/player` output until a native decoded-buffer source adapter exists.
Existing playback remains the fallback during the migration.

## 1. Stack discovered

- Package manager: npm (`package-lock.json` present).
- UI: React 19.3.0, React Native 0.88.2, Expo `~58.1.4`, Expo Router `~58.1.1`.
- TypeScript: `~6.0.3`, path alias `@/*`.
- Android: generated Gradle project, Kotlin `MainActivity`, C++ build files are
  not currently part of the app engine.
- Web: Expo Metro static output and PWA service worker.
- State: local React state, Zustand stores, AsyncStorage persistence, local
  filesystem media cache.

## 2. Audio implementation

### Main playback

`@rntp/player` is initialized in `index.js` and used by
`components/player/AudioPlayerBar.tsx`, `services/hymns/effectsPlayer.ts`, and
the hymn player. It provides media-session transport, background playback,
seeking, repeat, speed and local/remote URI playback.

### Hymn A/B remix

`services/hymns/remixEngine.ts` uses `react-native-audio-effects` to load local
files, create per-deck effects, play/pause/seek, apply an equal-power
crossfader and expose real native effects. `services/hymns/remixExport.ts`
uses `rns-audiomix` for local export.

### Live input mixer

`services/mixer/engine.ts` uses `react-native-audio-api` for microphone input,
gain/pan, biquad EQ, delay/echo, analyser and recording. Its current graph is
microphone-oriented and is not a sink for the TrackPlayer decoded stream.

### UI

`app/(tabs)/mixer.tsx` is the current mixer surface. It contains A/B deck
selection, crossfader, native effect buttons, transport controls, live input
controls, meters and persisted state. It is a single screen and should be
split into modules before a large professional console is added.

## 3. Native configuration

- `app.json` enables `react-native-audio-api`, `rns-audiomix`, background audio,
  microphone and foreground-service permissions.
- `plugins/withAudioEffectsAndroid.js` customizes the native audio-effects
  integration.
- `index.js` registers the headless TrackPlayer playback session.
- There is no Expo Module for a shared C++ engine and no JUCE dependency.

## 4. Storage and navigation

- Bible and Agpeya reference data are bundled JSON files under `data/`.
- Hymn audio/video is stored under the Expo document directory.
- Mixer state is versioned in `services/mixer/persistence.ts`.
- Navigation is Expo Router under `app/`.

## 5. Current strengths

- Background TrackPlayer lifecycle exists.
- Offline hymn files and local playback exist.
- A/B local-file effects are native and real.
- Persistent mixer state has validation and corruption fallback.
- TypeScript compilation and Expo config checks are available.

## 6. Current gaps

- No shared native PCM graph connects Bible/Agpeya/TrackPlayer to JUCE.
- No C++ DSP core or native bridge exists.
- No native unit-test target exists.
- The current live analyzer is microphone-only.
- Export is implemented by an existing native mix package, not a shared engine
  offline renderer.
- There is no formal preset/session schema beyond the current simple scene data.

## 7. Integration risks

1. TrackPlayer does not expose decoded PCM to JavaScript; sending samples over
   the bridge would violate real-time constraints.
2. JUCE Android integration must be validated against the selected JUCE release;
   a CMake-only assumption is unsafe for an Expo-generated project.
3. Adding a second output backend can create duplicate audio or competing audio
   focus sessions.
4. Native modules require an EAS/dev build; Expo Go is not a target runtime.
5. Android and iOS audio-session interruptions need platform adapters.

## 8. Recommended migration

1. Keep TrackPlayer as the application playback owner.
2. Add a headless JUCE DSP/session core with no UI dependencies.
3. Expose it through an Expo native module with commands and meter events.
4. Integrate local hymn files first as a proof-of-concept source.
5. Add a native decoded-buffer adapter only where the playback source can
   actually provide PCM.
6. Switch one controlled playback path at a time, with TrackPlayer fallback.
7. Add native tests and release-build verification before changing defaults.

## 9. Acceptance gate for the next phase

Do not claim the JUCE engine is integrated until a native vertical slice proves:
initialization, one local source, real playback, volume control, output, and
cleanup on the available platform. The current repository audit is complete;
that vertical slice is the next implementation gate.
