import { AudioContext, AudioManager, AudioRecorder } from 'react-native-audio-api';

export type MixerState = {
  channelVolumes: number[];
  channelMutes: boolean[];
  master: number;
  echo: number;
  delay: number;
  bass: number;
  mid: number;
  treble: number;
  zone1: number;
  zone2: number;
  micPriority: boolean;
};

const DEFAULT_STATE: MixerState = {
  channelVolumes: [0.8, 0.8, 0.8, 0.8, 0.8, 0.8],
  channelMutes: [false, false, false, false, false, false],
  master: 0.8, echo: 0.15, delay: 0.2, bass: 0, mid: 0, treble: 0,
  zone1: 0.8, zone2: 0.8, micPriority: true,
};

let context: AudioContext | null = null;
let recorder: AudioRecorder | null = null;
let inputGain: any = null;
let masterGain: any = null;
let echoGain: any = null;
let delayNode: any = null;
let bassFilter: any = null;
let midFilter: any = null;
let trebleFilter: any = null;
let state: MixerState = { ...DEFAULT_STATE, channelVolumes: [...DEFAULT_STATE.channelVolumes], channelMutes: [...DEFAULT_STATE.channelMutes] };

export function getMixerState(): MixerState { return { ...state, channelVolumes: [...state.channelVolumes], channelMutes: [...state.channelMutes] }; }

export async function startMixer(): Promise<void> {
  if (context && recorder?.isRecording()) return;
  const permission = await AudioManager.requestRecordingPermissions();
  if (permission !== 'Granted') throw new Error('يجب السماح باستخدام الميكروفون');
  await AudioManager.setAudioSessionActivity(true);
  context ??= new AudioContext({ latencyHint: 'interactive', androidOutputProfile: 'voiceCommunication' });
  recorder ??= new AudioRecorder({ androidInputPreset: 'voiceCommunication', iosVoiceProcessing: true });
  inputGain ??= context.createGain();
  masterGain ??= context.createGain();
  echoGain ??= context.createGain();
  delayNode ??= context.createDelay(2);
  bassFilter ??= context.createBiquadFilter();
  midFilter ??= context.createBiquadFilter();
  trebleFilter ??= context.createBiquadFilter();
  bassFilter.type = 'lowshelf'; bassFilter.frequency.value = 120;
  midFilter.type = 'peaking'; midFilter.frequency.value = 1000; midFilter.Q.value = 0.8;
  trebleFilter.type = 'highshelf'; trebleFilter.frequency.value = 6000;
  recorder.connect(context, inputGain);
  inputGain.connect(bassFilter);
  bassFilter.connect(midFilter);
  midFilter.connect(trebleFilter);
  trebleFilter.connect(masterGain);
  trebleFilter.connect(delayNode);
  delayNode.connect(echoGain);
  echoGain.connect(masterGain);
  masterGain.connect(context.destination);
  applyMixerState(state);
  const result = await recorder.start();
  if (result.status === 'error') throw new Error(result.message);
}

export async function stopMixer(): Promise<void> {
  if (recorder?.isRecording()) await recorder.stop();
  if (context) await AudioManager.setAudioSessionActivity(false);
}

export function applyMixerState(next: Partial<MixerState>): MixerState {
  state = { ...state, ...next, channelVolumes: next.channelVolumes ?? state.channelVolumes, channelMutes: next.channelMutes ?? state.channelMutes };
  if (inputGain) inputGain.gain.value = state.channelMutes[0] ? 0 : state.channelVolumes[0];
  if (masterGain) masterGain.gain.value = state.master;
  if (echoGain) echoGain.gain.value = state.echo;
  if (delayNode) delayNode.delayTime.value = Math.max(0.01, state.delay);
  if (bassFilter) bassFilter.gain.value = state.bass;
  if (midFilter) midFilter.gain.value = state.mid;
  if (trebleFilter) trebleFilter.gain.value = state.treble;
  return getMixerState();
}

export function getMixerLatency(): number { return recorder?.inputLatency ?? context?.outputLatency ?? 0; }
export function getDefaultMixerState(): MixerState { return getMixerState(); }
