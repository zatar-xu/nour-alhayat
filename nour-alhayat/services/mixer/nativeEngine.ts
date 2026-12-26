// TypeScript fallback. Metro resolves nativeEngine.native.ts or nativeEngine.web.ts
// on platform builds before this platform-neutral module.
export interface ProfessionalAudioNative {
  getEngineVersion(): string;
  createSession(sampleRate: number, blockSize: number, channels: number): number;
  setCoreParameters(sessionId: number, inputGainDb: number, outputGainDb: number, pan: number, limiterCeilingDb: number, limiterReleaseMs: number, bypass: boolean): void;
  beginParameterBatch(sessionId: number): void;
  endParameterBatch(sessionId: number): void;
  setEqBand(sessionId: number, bandIndex: number, frequencyHz: number, gainDb: number, q: number, enabled: boolean): void;
  setEqBandAdvanced(sessionId: number, bandIndex: number, frequencyHz: number, gainDb: number, q: number, enabled: boolean, filterType: number): void;
  setEqBandsAdvanced(sessionId: number, bands: string): void;
  setDynamics(sessionId: number, thresholdDb: number, ratio: number, attackMs: number, releaseMs: number): void;
  setNoiseGate(sessionId: number, enabled: boolean, thresholdDb: number, attackMs: number, holdMs: number, releaseMs: number, rangeDb: number): void;
  setExpander(sessionId: number, enabled: boolean, thresholdDb: number, ratio: number, attackMs: number, releaseMs: number, rangeDb: number): void;
  setMultibandCompressor(sessionId: number, enabled: boolean, lowCrossoverHz: number, highCrossoverHz: number, lowThresholdDb: number, midThresholdDb: number, highThresholdDb: number, lowRatio: number, midRatio: number, highRatio: number, attackMs: number, releaseMs: number, makeupGainDb: number): void;
  setDeEsser(sessionId: number, enabled: boolean, frequencyHz: number, q: number, thresholdDb: number, reductionDb: number, attackMs: number, releaseMs: number): void;
  setDynamicEq(sessionId: number, enabled: boolean, frequencyHz: number, q: number, thresholdDb: number, maxReductionDb: number, attackMs: number, releaseMs: number): void;
  setTransientShaper(sessionId: number, enabled: boolean, attack: number, sustain: number, attackMs: number, releaseMs: number): void;
  setRestoration(sessionId: number, noiseReduction: boolean, deClick: boolean, deClip: boolean, noiseThresholdDb: number, reductionDb: number, clickThreshold: number, clipCeiling: number): void;
  setAdvancedProcessing(sessionId: number, agcEnabled: boolean, agcTargetDb: number, agcMaxGainDb: number, agcAttackMs: number, agcReleaseMs: number, upwardEnabled: boolean, upwardThresholdDb: number, upwardRatio: number, upwardMaxGainDb: number, saturationEnabled: boolean, saturationMode: number, saturationDrive: number, saturationMix: number): void;
  setMasterAutomation(sessionId: number, points: string, enabled: boolean, loopMs: number): void;
  setHumRemoval(sessionId: number, enabled: boolean, frequencyHz: number, q: number): void;
  setRoutingAdvanced(sessionId: number, subgroupGainDb: number, fxSendDb: number, fxReturnDb: number, parallelMix: number): void;
  setSidechain(sessionId: number, enabled: boolean, thresholdDb: number, ratio: number, attackMs: number, releaseMs: number, rangeDb: number): void;
  setRoutingGraph(sessionId: number, routes: string): void;
  setAutomationLane(sessionId: number, parameter: string, points: string, enabled: boolean, loopMs: number): void;
  setVoiceProcessing(sessionId: number, enabled: boolean, formantShiftSemitones: number, presence: number, deReverb: boolean, deReverbAmount: number): void;
  setDelay(sessionId: number, timeMs: number, feedback: number, mix: number): void;
  setStereoWidth(sessionId: number, width: number): void;
  setBusRouting(sessionId: number, auxSendDb: number, auxReturnDb: number): void;
  setReverb(sessionId: number, roomSize: number, damping: number, wet: number, dry: number, width: number): void;
  setChorus(sessionId: number, rateHz: number, depth: number, mix: number): void;
  setEffectsRack(sessionId: number, delayMode: number, timeMs: number, feedback: number, mix: number, tap1Ms: number, tap2Ms: number, tap3Ms: number, tap1Gain: number, tap2Gain: number, tap3Gain: number, reverbMode: number, modulationMode: number, modulationRateHz: number, modulationDepth: number): void;
  getMeters(sessionId: number): string;
  getPerformanceMetrics(sessionId: number): string;
  getSpectrum(sessionId: number, bins: number): string;
  getMasteringMetrics(sessionId: number): string;
  getSpectrogram(sessionId: number, frames: number): string;
  getWaveform(sessionId: number, bins: number): string;
  getVectorscope(sessionId: number, points: number): string;
  renderFile(sessionId: number, inputPath: string, outputPath: string): string;
  startRealtimeFile(sessionId: number, inputPath: string): void;
  stopRealtime(sessionId: number): void;
  disposeSession(sessionId: number): void;
}

export const professionalAudioEngine: ProfessionalAudioNative | null = null;
