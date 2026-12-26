# Sidecar-inspired Universal Mixer implementation map

## Audit basis

The public Audbol/Sidecar repository and its Universal Mixer documentation were inspected before implementation. The relevant interaction model is:

- a persistent top-level workspace bar;
- mixer banks/layers below it;
- a signal-chain inspector for the selected strip;
- channel strips with meters, mute/solo and faders;
- separate routing, FX, monitoring, scenes, recorder, controls and setup pages;
- one shared realtime mixer core rather than separate playback engines.

Sidecar's own documentation describes the Universal Mixer as a touch-friendly interface with themes, user layers, a channel panel, routing, FX racks, scenes and a benchmark. The application below maps those concepts to the existing React Native + JUCE + RNTP architecture without copying Sidecar source code, artwork, branding or console firmware data.

## Mapping to Nour Al-Hayat

| Sidecar concept | Nour implementation |
|---|---|
| Universal Mixer surface | `components/mixer/SidecarUniversalMixer.tsx` |
| Console/workspace bar | `PAGES` and `WorkspaceTabs` |
| Banks/layers | `BANKS`, selected channel state, horizontal strips |
| Channel inspector | selected-strip chain panel and channel controls |
| Faders/meters | `Strip`, `Fader`, `Meter`, backed by `MixerState`/`MixerMeter` |
| Routing/FX/monitoring/scenes pages | existing mixer workspaces plus the new workspace shell |
| Shared engine | `ProfessionalMixerSession`, JUCE `MixerEngine`, RNTP Media3 PCM bridge |
| Safe parameter recall | native parameter batching and throttled master volume writes |

## Deliberate platform adaptation

Sidecar is a desktop JUCE/Rust application with direct audio-device access. Nour Al-Hayat is a React Native mobile application whose hymn transport must remain RNTP/Media3-compatible. Therefore the UI follows the Universal Mixer interaction model, while actual audio processing remains in the existing native JUCE session and the transport remains RNTP. A desktop-only plugin host, ASIO/CoreAudio device panel, and console-specific remote protocol cannot be represented as mobile functionality without a corresponding native backend.

## Acceptance gates

1. The new surface must compile in the Android and web workflows.
2. Fader changes must update the existing `MixerState` and native session, not a visual-only copy.
3. Selecting a strip must expose the same channel arrays used by the current mixer.
4. Existing Pro Studio, effects, mastering, analyzer, routing, transport, hymn, Bible and Agpeya screens remain available.
5. No Sidecar image, source file, logo, font, firmware data or proprietary console asset is bundled.
