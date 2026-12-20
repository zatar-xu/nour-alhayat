"use strict";

Object.defineProperty(exports, "__esModule", {
  value: true
});
exports.default = void 0;
var _reactNative = require("react-native");
/**
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */

function getNativeModule() {
  try {
    return _reactNative.TurboModuleRegistry.getEnforcing('TrackPlayer');
  } catch (error) {
    if (_reactNative.Platform.OS === 'web') {
      throw new Error('@nour/rntp-player: the native TurboModule was requested on web. Your bundler ' + "isn't resolving `.web.ts` platform extensions, so it picked the native " + 'module instead of the web implementation. Configure resolve extensions ' + "(e.g. ['.web.tsx', '.web.ts', '.web.js', ...]) — see the web installation docs.");
    }
    throw error;
  }
}
var _default = exports.default = getNativeModule();
//# sourceMappingURL=NativeTrackPlayer.js.map