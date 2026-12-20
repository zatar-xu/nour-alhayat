import {validateRouting} from './routing';

const assert = (value: boolean): void => { if (!value) throw new Error('routing assertion failed'); };
assert(validateRouting([{from: 'line-1', to: 'aux-1', gain: 1, preFader: false, enabled: true}]).valid);
assert(!validateRouting([{from: 'aux-1', to: 'aux-1', gain: 1, preFader: false, enabled: true}]).valid);
assert(!validateRouting([{from: 'a', to: 'b', gain: 1, preFader: false, enabled: true}, {from: 'b', to: 'a', gain: 1, preFader: false, enabled: true}]).valid);
