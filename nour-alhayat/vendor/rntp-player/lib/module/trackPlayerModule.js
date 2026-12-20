"use strict";

/**
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */

import { NativeEventEmitter, Platform } from 'react-native';
import TrackPlayer from "./NativeTrackPlayer.js";
export { TrackPlayer };
export const emitter = new NativeEventEmitter(Platform.OS === 'android' ? undefined : TrackPlayer);
//# sourceMappingURL=trackPlayerModule.js.map