import {TurboModule, TurboModuleRegistry} from 'react-native';

export interface Spec extends TurboModule {
  readonly getEngineVersion: () => string;
  readonly createSession: (sampleRate: number, blockSize: number, channels: number) => number;
  readonly setCoreParameters: (
    sessionId: number,
    inputGainDb: number,
    outputGainDb: number,
    pan: number,
    limiterCeilingDb: number,
    limiterReleaseMs: number,
    bypass: boolean,
  ) => void;
  readonly setEqBand: (
    sessionId: number,
    bandIndex: number,
    frequencyHz: number,
    gainDb: number,
    q: number,
    enabled: boolean,
  ) => void;
  readonly disposeSession: (sessionId: number) => void;
}

export default TurboModuleRegistry.getEnforcing<Spec>('NativeProfessionalAudio');
