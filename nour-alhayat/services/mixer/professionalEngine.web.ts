/**
 * Web/static-export boundary for the native JUCE session.
 *
 * The native implementation is intentionally kept out of the web module graph:
 * Expo's static renderer evaluates route modules in a Node process where the
 * React Native TurboModule registry does not exist.  The web mixer already has
 * its own Web Audio fallback, so native-only calls are represented as no-ops.
 */
export class ProfessionalMixerSession {
  readonly id = 0;

  static create(): ProfessionalMixerSession | null {
    return null;
  }

  apply(..._args: unknown[]): void {}
  setNoiseGate(..._args: unknown[]): void {}
  setExpander(..._args: unknown[]): void {}
  spectrum(_bins = 32): number[] { return []; }
  masteringMetrics(): null { return null; }
  spectrogram(_frames = 16): number[][] { return []; }
  waveform(_bins = 128): number[] { return []; }
  vectorscope(_points = 64): Array<[number, number]> { return []; }
  renderFile(_inputPath: string, _outputPath: string): string | null { return null; }
  startRealtimeFile(_inputPath: string): boolean { return false; }
  stopRealtime(): void {}
  setRouting(..._args: unknown[]): void {}
  dispose(): void {}
}
