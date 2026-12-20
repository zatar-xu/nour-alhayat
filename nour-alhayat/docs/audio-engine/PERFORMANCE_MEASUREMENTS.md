# Audio performance measurements

`MixerEngine` records `lastProcessMs` and `maxProcessMs` for each processed
block. The TurboModule exposes them through `getPerformanceMetrics`, including
the configured block budget (`512 / 48000 * 1000 = 10.67 ms`). The UI displays
the maximum observed block time beside the mastering meters.

The values are runtime measurements, not estimates. They must be collected on
representative Android devices with the final APK while testing speaker,
Bluetooth, background playback, and the maximum enabled effect chain. No claim
of device-wide CPU, memory, battery, or underrun performance is made until that
matrix is executed.
