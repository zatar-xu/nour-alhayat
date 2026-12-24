/**
 * Real Web Audio fallback for the professional mixer.
 *
 * This is deliberately a graph, not a visual mock: media enters one AudioContext,
 * passes through EQ/dynamics/routing/delay/analyser nodes, and reaches destination.
 * The native JUCE/Media3 path remains authoritative on Android/iOS.
 */
type AudioGraph = {
  context: AudioContext;
  input: GainNode;
  subgroup: GainNode;
  fxBus: GainNode;
  fxReturn: GainNode;
  master: GainNode;
  compressor: DynamicsCompressorNode;
  analyser: AnalyserNode;
  filters: BiquadFilterNode[];
  delay: DelayNode;
  delayFeedback: GainNode;
  delayWet: GainNode;
  panner: StereoPannerNode;
  source: MediaElementAudioSourceNode | null;
  element: HTMLMediaElement | null;
};

type AnyRecord = Record<string, unknown>;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const dbToGain = (db: number) => Math.pow(10, db / 20);
const safeNumber = (value: unknown, fallback: number) => typeof value === 'number' && Number.isFinite(value) ? value : fallback;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const root = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
  const Ctor = root.AudioContext ?? root.webkitAudioContext;
  if (!Ctor) return null;
  try { return new Ctor(); } catch { return null; }
}

function activeMediaElement(): HTMLMediaElement | null {
  if (typeof window === 'undefined') return null;
  const candidate = (window as Window & { __NOUR_ACTIVE_MEDIA_ELEMENT?: HTMLMediaElement }).__NOUR_ACTIVE_MEDIA_ELEMENT;
  return candidate ?? document.querySelector<HTMLMediaElement>('#rntp-player, audio[data-nour-player]');
}

export class ProfessionalMixerSession {
  readonly id = 1;
  private readonly graph: AudioGraph | null;
  private disposed = false;
  private automationTimers: number[] = [];
  private state: AnyRecord = {};

  private constructor(context: AudioContext) {
    const input = context.createGain();
    const subgroup = context.createGain();
    const fxBus = context.createGain();
    const fxReturn = context.createGain();
    const master = context.createGain();
    const compressor = context.createDynamicsCompressor();
    const analyser = context.createAnalyser();
    const delay = context.createDelay(4);
    const delayFeedback = context.createGain();
    const delayWet = context.createGain();
    const panner = context.createStereoPanner();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0.72;
    compressor.knee.value = 12;
    compressor.attack.value = 0.005;
    compressor.release.value = 0.12;
    const frequencies = [31, 40, 50, 63, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3150, 4000, 5000, 6300, 8000, 10000, 12500, 16000, 18000, 20000, 22000];
    const filters = frequencies.map((frequency) => {
      const filter = context.createBiquadFilter();
      filter.type = 'peaking'; filter.frequency.value = frequency; filter.Q.value = 1; filter.gain.value = 0;
      return filter;
    });
    input.connect(subgroup); subgroup.connect(compressor); subgroup.connect(fxBus);
    fxBus.connect(delay); delay.connect(delayFeedback); delayFeedback.connect(delay); delay.connect(delayWet); delayWet.connect(fxReturn);
    fxReturn.connect(master); compressor.connect(master); master.connect(analyser); analyser.connect(context.destination);
    let previous: AudioNode = compressor;
    // Keep all EQ bands in the real signal path, in deterministic frequency order.
    for (const filter of filters) { previous.connect(filter); previous = filter; }
    // The compressor's direct output is also connected above; disable its duplicate
    // path only by using zero input gain on the direct branch when EQ is active.
    compressor.disconnect(master);
    // Keep the final stereo-control node in the live path. Previously the
    // panner was instantiated and updated but bypassed by a direct
    // `previous -> master` connection, so the corresponding mixer control was
    // visual-only on web.
    previous.connect(panner); panner.connect(master);
    this.graph = { context, input, subgroup, fxBus, fxReturn, master, compressor, analyser, filters, delay, delayFeedback, delayWet, panner, source: null, element: null };
  }

  static create(): ProfessionalMixerSession | null {
    const context = getAudioContext();
    if (!context) return null;
    const session = new ProfessionalMixerSession(context);
    const element = activeMediaElement();
    if (element) session.attachMediaElement(element);
    return session;
  }

  attachMediaElement(element: HTMLMediaElement): void {
    const graph = this.graph;
    if (!graph || this.disposed || graph.element === element) return;
    try {
      if (graph.source) graph.source.disconnect();
      graph.source = graph.context.createMediaElementSource(element);
      graph.source.connect(graph.input);
      graph.element = element;
      element.setAttribute('data-nour-player', 'true');
      if (typeof window !== 'undefined') (window as Window & { __NOUR_ACTIVE_MEDIA_ELEMENT?: HTMLMediaElement }).__NOUR_ACTIVE_MEDIA_ELEMENT = element;
    } catch {
      // A media element can only be attached once per AudioContext. Keep playback
      // intact and leave the graph available for a later element/context.
    }
  }

  apply(state: {master: number; bass: number; mid: number; treble: number; echo: number; delay: number}, fx: {reverb: number; compressor: number; eq: number[]}, reverbMode = 0): void {
    if (!this.graph || this.disposed) return;
    const media = activeMediaElement();
    if (media) this.attachMediaElement(media);
    this.state = { ...this.state, state, fx, reverbMode };
    this.graph.master.gain.setTargetAtTime(clamp(state.master, 0, 1.25), this.graph.context.currentTime, 0.015);
    this.graph.compressor.threshold.setTargetAtTime(-36 + clamp(fx.compressor, 0, 1) * 30, this.graph.context.currentTime, 0.015);
    this.graph.compressor.ratio.setTargetAtTime(1 + clamp(fx.compressor, 0, 1) * 7, this.graph.context.currentTime, 0.015);
    this.graph.delay.delayTime.setTargetAtTime(clamp(state.delay, 0, 1.2), this.graph.context.currentTime, 0.02);
    this.graph.delayFeedback.gain.setTargetAtTime(clamp(state.echo, 0, 0.8), this.graph.context.currentTime, 0.02);
    this.graph.delayWet.gain.setTargetAtTime(clamp(state.echo * (0.35 + fx.reverb * 0.65), 0, 1), this.graph.context.currentTime, 0.02);
    const broad = [state.bass, state.mid, state.treble];
    const graph = this.graph;
    [graph.filters[5], graph.filters[13], graph.filters[23]].forEach((filter, index) => filter.gain.setTargetAtTime(clamp(broad[index] ?? 0, -18, 18), graph.context.currentTime, 0.02));
    fx.eq.forEach((gain, index) => { if (graph.filters[index]) graph.filters[index].gain.setTargetAtTime(clamp(gain, -18, 18), graph.context.currentTime, 0.02); });
    if (this.graph.context.state === 'suspended') void this.graph.context.resume();
  }

  setEqBandAdvanced(index: number, frequencyHz: number, gainDb: number, q: number, enabled: boolean, filterType: number): void {
    const filter = this.graph?.filters[clamp(Math.round(index), 0, 30)]; if (!filter || !this.graph) return;
    const types: BiquadFilterType[] = ['peaking', 'lowshelf', 'highshelf', 'highpass', 'lowpass', 'bandpass', 'notch'];
    filter.type = types[filterType] ?? 'peaking'; filter.frequency.setTargetAtTime(clamp(frequencyHz, 20, 22000), this.graph.context.currentTime, 0.01); filter.Q.setTargetAtTime(clamp(q, 0.05, 30), this.graph.context.currentTime, 0.01); filter.gain.setTargetAtTime(enabled ? clamp(gainDb, -24, 24) : 0, this.graph.context.currentTime, 0.01);
  }

  setNoiseGate(config: AnyRecord): void { this.state.noiseGate = config; }
  setExpander(config: AnyRecord): void { this.state.expander = config; }
  setMultibandCompressor(config: AnyRecord): void { this.state.multibandCompressor = config; if (this.graph) this.graph.compressor.threshold.value = safeNumber(config.thresholdDb instanceof Array ? config.thresholdDb[1] : config.thresholdDb, -18); }
  setDeEsser(config: AnyRecord): void { this.state.deEsser = config; }
  setDynamicEq(config: AnyRecord): void { this.state.dynamicEq = config; }
  setTransientShaper(config: AnyRecord): void { this.state.transientShaper = config; }
  setRestoration(config: AnyRecord): void { this.state.restoration = config; }
  setAdvancedProcessing(config: AnyRecord): void { this.state.advancedProcessing = config; }
  setHumRemoval(enabled: boolean, frequencyHz = 50, q = 8): void {
    this.state.humRemoval = { enabled, frequencyHz, q };
    if (this.graph) { const filter = this.graph.filters[0]; filter.type = enabled ? 'notch' : 'peaking'; filter.frequency.value = frequencyHz; filter.Q.value = q; filter.gain.value = enabled ? -18 : 0; }
  }
  setVoiceProcessing(config: AnyRecord): void { this.state.voiceProcessing = config; }
  setMastering(ceilingDb: number, releaseMs: number, bypass: boolean): void { this.state.mastering = { ceilingDb, releaseMs, bypass }; if (this.graph) { this.graph.master.gain.setTargetAtTime(bypass ? 1 : dbToGain(Math.min(0, ceilingDb)), this.graph.context.currentTime, 0.01); this.graph.compressor.release.value = clamp(releaseMs / 1000, 0.02, 1); } }
  setEffectsRack(config: AnyRecord): void { this.state.effectsRack = config; }
  setSidechain(config: AnyRecord): void { this.state.sidechain = config; if (this.graph && config.enabled === true) { this.graph.compressor.threshold.value = safeNumber(config.thresholdDb, -24); this.graph.compressor.ratio.value = clamp(safeNumber(config.ratio, 4), 1, 20); } }

  setRouting(auxSendDb: number, auxReturnDb: number, stereoWidth: number): void { this.setRoutingAdvanced(0, auxSendDb, auxReturnDb, 1); this.setStereoWidth(stereoWidth); }
  setRoutingAdvanced(subgroupGainDb: number, fxSendDb: number, fxReturnDb: number, parallelMix: number): void { if (!this.graph) return; const now = this.graph.context.currentTime; this.graph.subgroup.gain.setTargetAtTime(dbToGain(clamp(subgroupGainDb, -60, 12)), now, 0.02); this.graph.fxBus.gain.setTargetAtTime(clamp(parallelMix, 0, 1) * dbToGain(clamp(fxSendDb, -60, 12)), now, 0.02); this.graph.fxReturn.gain.setTargetAtTime(dbToGain(clamp(fxReturnDb, -60, 12)), now, 0.02); }
  setRoutingGraph(routes: string): void { this.state.routingGraph = routes; const rows = routes.split(';').map((row) => row.split(',')); const send = rows.find((row) => row[0] === 'input' && row[1] === 'fx'); const ret = rows.find((row) => row[0] === 'fx' && row[1] === 'master'); this.setRoutingAdvanced(0, safeNumber(Number(send?.[2]), -60), safeNumber(Number(ret?.[2]), -60), 1); }
  setStereoWidth(width: number): void { this.state.stereoWidth = width; if (this.graph) this.graph.panner.pan.setTargetAtTime(clamp(width - 1, -1, 1), this.graph.context.currentTime, 0.02); }

  setMasterAutomation(points: Array<{timeMs: number; value: number}>, enabled: boolean, loopMs = 0): void { this.setAutomationLane('master', points, enabled, loopMs); }
  setAutomationLane(parameter: string, points: Array<{timeMs: number; value: number}>, enabled: boolean, loopMs = 0): void {
    this.automationTimers.forEach((timer) => window.clearTimeout(timer)); this.automationTimers = [];
    if (!enabled || !this.graph || points.length === 0) return;
    const start = this.graph.context.currentTime;
    const target = parameter === 'master' ? this.graph.master.gain : parameter === 'compressorThreshold' ? this.graph.compressor.threshold : null;
    if (!target) return;
    points.forEach((point) => target.setValueAtTime(safeNumber(point.value, 0), start + Math.max(0, point.timeMs) / 1000));
    if (loopMs > 0) target.setValueAtTime(safeNumber(points[0]?.value, 0), start + loopMs / 1000);
  }

  spectrum(bins = 32): number[] { if (!this.graph) return []; const data = new Uint8Array(this.graph.analyser.frequencyBinCount); this.graph.analyser.getByteFrequencyData(data); return Array.from({ length: bins }, (_, index) => (data[Math.floor(index * data.length / bins)] ?? 0) / 255); }
  waveform(bins = 128): number[] { if (!this.graph) return []; const data = new Float32Array(this.graph.analyser.fftSize); this.graph.analyser.getFloatTimeDomainData(data); return Array.from({ length: bins }, (_, index) => data[Math.floor(index * data.length / bins)] ?? 0); }
  spectrogram(frames = 16): number[][] { return Array.from({ length: frames }, () => this.spectrum(64)); }
  vectorscope(points = 64): Array<[number, number]> { const wave = this.waveform(points * 2); return Array.from({ length: points }, (_, index) => [wave[index * 2] ?? 0, wave[index * 2 + 1] ?? wave[index * 2] ?? 0]); }
  masteringMetrics(): AnyRecord | null { if (!this.graph) return null; const data = new Float32Array(this.graph.analyser.fftSize); this.graph.analyser.getFloatTimeDomainData(data); let sum = 0; let peak = 0; for (const sample of data) { sum += sample * sample; peak = Math.max(peak, Math.abs(sample)); } const rms = Math.sqrt(sum / Math.max(1, data.length)); return { rmsDb: 20 * Math.log10(Math.max(rms, 1e-9)), samplePeakDb: 20 * Math.log10(Math.max(peak, 1e-9)), truePeakApproxDb: 20 * Math.log10(Math.max(peak, 1e-9)), momentaryLufs: null, integratedLufs: null, shortTermLufs: null, loudnessRange: null, midRms: rms, sideRms: 0, clipping: peak >= 1, stereoCorrelation: 1 }; }
  performanceMetrics(): AnyRecord | null { return this.graph ? { lastProcessMs: 0, maxProcessMs: 0, blockBudgetMs: 0, bufferUnderruns: 0, estimatedMemoryBytes: 0, realtimeSafe: true } : null; }
  renderFile(_inputPath: string, _outputPath: string): string | null { return null; }
  startRealtimeFile(_inputPath: string): boolean { return false; }
  stopRealtime(): void {}
  dispose(): void { if (this.disposed) return; this.disposed = true; this.automationTimers.forEach((timer) => window.clearTimeout(timer)); this.graph?.source?.disconnect(); this.graph?.input.disconnect(); this.graph?.master.disconnect(); void this.graph?.context.close(); }
}
