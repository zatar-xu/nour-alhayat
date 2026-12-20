import type {MixerPreset} from './presets';
import {exportMixerPreset, importMixerPreset} from './presetTransfer';
const record = {id: 'preset:transfer', name: 'Transfer', version: 1, updatedAt: 10, state: {channelVolumes: [1], channelPans: [0], channelMutes: [false], channelSolos: [false], master: 1, echo: 0, delay: 0, bass: 0, mid: 0, treble: 0, zone1: 1, zone2: 1, micPriority: true}} as MixerPreset;
const roundTrip = importMixerPreset(exportMixerPreset(record, 'preset'));
if (roundTrip.kind !== 'preset' || roundTrip.record.id !== record.id) throw new Error('validated transfer round trip failed');
for (const raw of ['', '{', JSON.stringify({schema: 'nour-mixer', version: 1, kind: 'preset', record: {...record, state: {...record.state, master: 9}}})]) { let rejected = false; try { importMixerPreset(raw); } catch { rejected = true; } if (!rejected) throw new Error('malformed transfer accepted'); }
