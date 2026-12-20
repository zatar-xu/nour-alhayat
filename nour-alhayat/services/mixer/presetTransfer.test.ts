import {exportMixerPreset, importMixerPreset} from './presetTransfer';

const sample = {id: 'p1', name: 'Test', version: 1, updatedAt: 1, state: {channelVolumes: [1], channelPans: [0], channelMutes: [false], channelSolos: [false], master: 1, echo: 0, delay: 0, bass: 0, mid: 0, treble: 0, zone1: 1, zone2: 1, micPriority: true}} as never;
const roundTrip = importMixerPreset(exportMixerPreset(sample, 'preset'));
if (roundTrip.kind !== 'preset' || roundTrip.record.id !== 'p1') throw new Error('preset transfer round trip failed');
