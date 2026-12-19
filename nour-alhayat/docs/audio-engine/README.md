# Professional Audio Engine Workstream

This directory contains the audited implementation plan and evidence for the requested JUCE + React Native audio-engine work.

Current application facts and blockers are in `PROJECT_AUDIT.md`. The architecture decision is in `ARCHITECTURE.md`. The requested large feature set is deliberately staged: native DSP must be real and testable before UI controls are advertised as functional.

Research references:

- [React Native pure C++ Turbo Native Modules](https://reactnative.dev/docs/the-new-architecture/pure-cxx-modules)
- [Expo Module API](https://docs.expo.dev/modules/module-api/)
- [Expo custom native code](https://docs.expo.dev/workflow/customizing/)
- [JUCE AudioProcessorGraph tutorial](https://juce.com/tutorials/tutorial_audio_processor_graph/)

Do not include credentials or cookies in this workstream.
