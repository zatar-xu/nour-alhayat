import { professionalAudioEngine } from './nativeEngine';

type NativeEngine = NonNullable<typeof professionalAudioEngine>;

export class ProfessionalMixerSession {
  private constructor(private readonly native: NativeEngine, readonly id: number) {}

  static create(): ProfessionalMixerSession | null {
    if (!professionalAudioEngine) return null;
    try {
      const id = professionalAudioEngine.createSession(48000, 512, 2);
      return new ProfessionalMixerSession(professionalAudioEngine, id);
    } catch { return null; }
  }

  apply(state: {master: number; bass: number; mid: number; treble: number; echo: number; delay: number}, fx: {reverb: number; compressor: number; eq: number[]}, reverbMode = 0): void {
    this.native.setCoreParameters(this.id, 0, 20 * Math.log10(Math.max(0.001, state.master)), 0,
      -1, 100, false);
    this.native.setDynamics(this.id, -36 + fx.compressor * 30, 1 + fx.compressor * 7, 5, 120);
    this.native.setDelay(this.id, state.delay * 1000, Math.min(0.8, state.echo), state.echo * 0.5);
    this.native.setBusRouting(this.id, -60 + fx.reverb * 60, 0);
    this.native.setReverb(this.id, 0.3 + fx.reverb * 0.7, 0.5, fx.reverb, 1 - fx.reverb, 1);
    // JUCE owns the actual rack. Keep the selected room model in the same
    // native update so there is no transient second configuration.
    this.native.setEffectsRack(this.id, 0, state.delay * 1000, Math.min(0.8, state.echo), state.echo * 0.5,
      120, 240, 360, 0.5, 0.25, 0.125, Math.max(0, Math.min(4, reverbMode)), 0, 1.5, 0);
    this.native.setStereoWidth(this.id, 1);
    const frequencies = [100, 500, 2000, 8000];
    fx.eq.forEach((gain, index) => this.native.setEqBand(this.id, index, frequencies[index] ?? 1000, gain, 0.707, gain !== 0));
  }
  setEqBandAdvanced(bandIndex: number, frequencyHz: number, gainDb: number, q: number, enabled: boolean, filterType: number): void { this.native.setEqBandAdvanced(this.id, bandIndex, frequencyHz, gainDb, q, enabled, filterType); }
  setEqBandsAdvanced(bands: Array<{frequencyHz: number; gainDb: number; q: number; enabled: boolean; filterType: number}>): void {
    const encoded = bands.map((band) => [band.frequencyHz, band.gainDb, band.q, band.enabled ? 1 : 0, band.filterType].join(',')).join(';');
    this.native.setEqBandsAdvanced(this.id, encoded);
  }

  beginParameterBatch(): void { this.native.beginParameterBatch(this.id); }
  endParameterBatch(): void { this.native.endParameterBatch(this.id); }

  setNoiseGate(config: {enabled: boolean; thresholdDb: number; attackMs: number; holdMs: number; releaseMs: number; rangeDb: number}): void { this.native.setNoiseGate(this.id, config.enabled, config.thresholdDb, config.attackMs, config.holdMs, config.releaseMs, config.rangeDb); }
  setExpander(config: {enabled: boolean; thresholdDb: number; ratio: number; attackMs: number; releaseMs: number; rangeDb: number}): void { this.native.setExpander(this.id, config.enabled, config.thresholdDb, config.ratio, config.attackMs, config.releaseMs, config.rangeDb); }
  setMultibandCompressor(config: {enabled: boolean; lowCrossoverHz: number; highCrossoverHz: number; thresholdDb: [number, number, number]; ratio: [number, number, number]; attackMs: number; releaseMs: number; makeupGainDb: number}): void { this.native.setMultibandCompressor(this.id, config.enabled, config.lowCrossoverHz, config.highCrossoverHz, ...config.thresholdDb, ...config.ratio, config.attackMs, config.releaseMs, config.makeupGainDb); }
  setDeEsser(config: {enabled: boolean; frequencyHz: number; q: number; thresholdDb: number; reductionDb: number; attackMs: number; releaseMs: number}): void { this.native.setDeEsser(this.id, config.enabled, config.frequencyHz, config.q, config.thresholdDb, config.reductionDb, config.attackMs, config.releaseMs); }
  setDynamicEq(config: {enabled: boolean; frequencyHz: number; q: number; thresholdDb: number; maxReductionDb: number; attackMs: number; releaseMs: number}): void { this.native.setDynamicEq(this.id, config.enabled, config.frequencyHz, config.q, config.thresholdDb, config.maxReductionDb, config.attackMs, config.releaseMs); }
  setTransientShaper(config: {enabled: boolean; attack: number; sustain: number; attackMs: number; releaseMs: number}): void { this.native.setTransientShaper(this.id, config.enabled, config.attack, config.sustain, config.attackMs, config.releaseMs); }
  setRestoration(config: {noiseReduction: boolean; deClick: boolean; deClip: boolean; noiseThresholdDb: number; reductionDb: number; clickThreshold: number; clipCeiling: number}): void { this.native.setRestoration(this.id, config.noiseReduction, config.deClick, config.deClip, config.noiseThresholdDb, config.reductionDb, config.clickThreshold, config.clipCeiling); }
  setAdvancedProcessing(config: {agcEnabled: boolean; agcTargetDb: number; agcMaxGainDb: number; agcAttackMs: number; agcReleaseMs: number; upwardEnabled: boolean; upwardThresholdDb: number; upwardRatio: number; upwardMaxGainDb: number; saturationEnabled: boolean; saturationMode: number; saturationDrive: number; saturationMix: number}): void { this.native.setAdvancedProcessing(this.id, config.agcEnabled, config.agcTargetDb, config.agcMaxGainDb, config.agcAttackMs, config.agcReleaseMs, config.upwardEnabled, config.upwardThresholdDb, config.upwardRatio, config.upwardMaxGainDb, config.saturationEnabled, config.saturationMode, config.saturationDrive, config.saturationMix); }
  setMasterAutomation(points: Array<{timeMs: number; value: number}>, enabled: boolean, loopMs = 0): void { const encoded = points.map((point) => `${point.timeMs}:${point.value}`).join(';'); this.native.setMasterAutomation(this.id, encoded, enabled, loopMs); }
  setMastering(ceilingDb: number, releaseMs: number, bypass: boolean): void { this.native.setCoreParameters(this.id, 0, 0, 0, ceilingDb, releaseMs, bypass); }
  setHumRemoval(enabled: boolean, frequencyHz = 50, q = 8): void { this.native.setHumRemoval(this.id, enabled, frequencyHz, q); }
  setRoutingAdvanced(subgroupGainDb: number, fxSendDb: number, fxReturnDb: number, parallelMix: number): void { this.native.setRoutingAdvanced(this.id, subgroupGainDb, fxSendDb, fxReturnDb, parallelMix); }
  setSidechain(config: {enabled: boolean; thresholdDb: number; ratio: number; attackMs: number; releaseMs: number; rangeDb: number}): void { this.native.setSidechain(this.id, config.enabled, config.thresholdDb, config.ratio, config.attackMs, config.releaseMs, config.rangeDb); }
  setRoutingGraph(routes: string): void { this.native.setRoutingGraph(this.id, routes); }
  setAutomationLane(parameter: string, points: Array<{timeMs: number; value: number}>, enabled: boolean, loopMs = 0): void { this.native.setAutomationLane(this.id, parameter, points.map((point) => `${point.timeMs}:${point.value}`).join(';'), enabled, loopMs); }
  setVoiceProcessing(config: {enabled: boolean; formantShiftSemitones: number; presence: number; deReverb: boolean; deReverbAmount: number}): void { this.native.setVoiceProcessing(this.id, config.enabled, config.formantShiftSemitones, config.presence, config.deReverb, config.deReverbAmount); }
  setEffectsRack(config: {delayMode: number; timeMs: number; feedback: number; mix: number; tapTimesMs: [number, number, number]; tapGains: [number, number, number]; reverbMode: number; modulationMode: number; modulationRateHz: number; modulationDepth: number}): void {
    this.native.setEffectsRack(this.id, config.delayMode, config.timeMs, config.feedback, config.mix,
      ...config.tapTimesMs, ...config.tapGains, config.reverbMode, config.modulationMode,
      config.modulationRateHz, config.modulationDepth);
  }

  spectrum(bins = 32): number[] {
    try { return JSON.parse(this.native.getSpectrum(this.id, bins)) as number[]; } catch { return []; }
  }

  masteringMetrics(): {rmsDb: number; samplePeakDb: number; truePeakApproxDb: number; momentaryLufs: number; integratedLufs: number; shortTermLufs: number; loudnessRange: number; midRms: number; sideRms: number; clipping: boolean; stereoCorrelation: number} | null {
    try { return JSON.parse(this.native.getMasteringMetrics(this.id)); } catch { return null; }
  }
  performanceMetrics(): {lastProcessMs: number; maxProcessMs: number; blockBudgetMs: number; bufferUnderruns: number; estimatedMemoryBytes: number; realtimeSafe: boolean} | null {
    try { return JSON.parse(this.native.getPerformanceMetrics(this.id)) as {lastProcessMs: number; maxProcessMs: number; blockBudgetMs: number; bufferUnderruns: number; estimatedMemoryBytes: number; realtimeSafe: boolean}; } catch { return null; }
  }

  spectrogram(frames = 16): number[][] {
    try { return JSON.parse(this.native.getSpectrogram(this.id, frames)) as number[][]; } catch { return []; }
  }

  waveform(bins = 128): number[] {
    try { return JSON.parse(this.native.getWaveform(this.id, bins)) as number[]; } catch { return []; }
  }

  vectorscope(points = 64): Array<[number, number]> {
    try { return JSON.parse(this.native.getVectorscope(this.id, points)) as Array<[number, number]>; } catch { return []; }
  }

  renderFile(inputPath: string, outputPath: string): string | null {
    try { return this.native.renderFile(this.id, inputPath, outputPath); } catch { return null; }
  }

  startRealtimeFile(inputPath: string): boolean {
    try { this.native.startRealtimeFile(this.id, inputPath); return true; } catch { return false; }
  }

  stopRealtime(): void { try { this.native.stopRealtime(this.id); } catch {} }

  setRouting(auxSendDb: number, auxReturnDb: number, stereoWidth: number): void {
    this.native.setBusRouting(this.id, auxSendDb, auxReturnDb);
    this.native.setStereoWidth(this.id, stereoWidth);
  }

  dispose(): void { try { this.native.disposeSession(this.id); } catch {} }
}
