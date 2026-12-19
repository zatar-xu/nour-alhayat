# Threading Model

- JS thread: navigation, controls, persistence requests, and throttled meter rendering.
- Native control thread: validates commands and publishes immutable parameter snapshots.
- Audio thread: reads the latest snapshot and processes fixed-size buffers only.
- Platform audio thread: owns AudioTrack/AVAudioEngine callbacks and device lifecycle.
- Worker thread: offline export, waveform analysis, preset migrations, and cache work.

Never block the audio thread on JS, storage, network, or a mutex held by UI code. Shutdown uses an explicit state machine: `created -> prepared -> running -> stopping -> disposed`.
