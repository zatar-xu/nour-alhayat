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
  readonly beginParameterBatch: (sessionId: number) => void;
  readonly endParameterBatch: (sessionId: number) => void;
  readonly setEqBand: (
    sessionId: number,
    bandIndex: number,
    frequencyHz: number,
    gainDb: number,
    q: number,
    enabled: boolean,
  ) => void;
  readonly setEqBandAdvanced: (sessionId: number, bandIndex: number, frequencyHz: number, gainDb: number, q: number, enabled: boolean, filterType: number) => void;
  readonly setEqBandsAdvanced: (sessionId: number, bands: string) => void;
  readonly setDynamics: (
    sessionId: number,
    thresholdDb: number,
    ratio: number,
    attackMs: number,
    releaseMs: number,
  ) => void;
  readonly setNoiseGate: (sessionId: number, enabled: boolean, thresholdDb: number, attackMs: number, holdMs: number, releaseMs: number, rangeDb: number) => void;
  readonly setExpander: (sessionId: number, enabled: boolean, thresholdDb: number, ratio: number, attackMs: number, releaseMs: number, rangeDb: number) => void;
  readonly setMultibandCompressor: (sessionId: number, enabled: boolean, lowCrossoverHz: number, highCrossoverHz: number, lowThresholdDb: number, midThresholdDb: number, highThresholdDb: number, lowRatio: number, midRatio: number, highRatio: number, attackMs: number, releaseMs: number, makeupGainDb: number) => void;
  readonly setDeEsser: (sessionId: number, enabled: boolean, frequencyHz: number, q: number, thresholdDb: number, reductionDb: number, attackMs: number, releaseMs: number) => void;
  readonly setDynamicEq: (sessionId: number, enabled: boolean, frequencyHz: number, q: number, thresholdDb: number, maxReductionDb: number, attackMs: number, releaseMs: number) => void;
  readonly setTransientShaper: (sessionId: number, enabled: boolean, attack: number, sustain: number, attackMs: number, releaseMs: number) => void;
  readonly setRestoration: (sessionId: number, noiseReduction: boolean, deClick: boolean, deClip: boolean, noiseThresholdDb: number, reductionDb: number, clickThreshold: number, clipCeiling: number) => void;
  readonly setAdvancedProcessing: (sessionId: number, agcEnabled: boolean, agcTargetDb: number, agcMaxGainDb: number, agcAttackMs: number, agcReleaseMs: number, upwardEnabled: boolean, upwardThresholdDb: number, upwardRatio: number, upwardMaxGainDb: number, saturationEnabled: boolean, saturationMode: number, saturationDrive: number, saturationMix: number) => void;
  readonly setMasterAutomation: (sessionId: number, points: string, enabled: boolean, loopMs: number) => void;
  readonly setHumRemoval: (sessionId: number, enabled: boolean, frequencyHz: number, q: number) => void;
  readonly setRoutingAdvanced: (sessionId: number, subgroupGainDb: number, fxSendDb: number, fxReturnDb: number, parallelMix: number) => void;
  readonly setSidechain: (sessionId: number, enabled: boolean, thresholdDb: number, ratio: number, attackMs: number, releaseMs: number, rangeDb: number) => void;
  readonly setRoutingGraph: (sessionId: number, routes: string) => void;
  readonly setAutomationLane: (sessionId: number, parameter: string, points: string, enabled: boolean, loopMs: number) => void;
  readonly setVoiceProcessing: (sessionId: number, enabled: boolean, formantShiftSemitones: number, presence: number, deReverb: boolean, deReverbAmount: number) => void;
  readonly setDelay: (
    sessionId: number,
    timeMs: number,
    feedback: number,
    mix: number,
  ) => void;
  readonly setStereoWidth: (sessionId: number, width: number) => void;
  readonly setReverb: (
    sessionId: number,
    roomSize: number,
    damping: number,
    wet: number,
    dry: number,
    width: number,
  ) => void;
  readonly setChorus: (
    sessionId: number,
    rateHz: number,
    depth: number,
    mix: number,
  ) => void;
  readonly setEffectsRack: (
    sessionId: number,
    delayMode: number,
    delayTimeMs: number,
    delayFeedback: number,
    delayMix: number,
    tap1Ms: number,
    tap2Ms: number,
    tap3Ms: number,
    tap1Gain: number,
    tap2Gain: number,
    tap3Gain: number,
    reverbMode: number,
    modulationMode: number,
    modulationRateHz: number,
    modulationDepth: number,
  ) => void;
  readonly setBusRouting: (sessionId: number, auxSendDb: number, auxReturnDb: number) => void;
  readonly getMeters: (sessionId: number) => string;
  readonly getPerformanceMetrics: (sessionId: number) => string;
  readonly getSpectrum: (sessionId: number, bins: number) => string;
  readonly getMasteringMetrics: (sessionId: number) => string;
  readonly getSpectrogram: (sessionId: number, frames: number) => string;
  readonly getWaveform: (sessionId: number, bins: number) => string;
  readonly getVectorscope: (sessionId: number, points: number) => string;
  readonly renderFile: (sessionId: number, inputPath: string, outputPath: string) => string;
  readonly startRealtimeFile: (sessionId: number, inputPath: string) => void;
  readonly stopRealtime: (sessionId: number) => void;
  readonly disposeSession: (sessionId: number) => void;
}

// Codegen requires a direct `get` call. The platform-specific nativeEngine module
// is only loaded in native builds; the web resolver uses nativeEngine.web.ts.
export default TurboModuleRegistry.get<Spec>('NativeProfessionalAudio');
