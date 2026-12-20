"use strict";

Object.defineProperty(exports, "__esModule", {
  value: true
});
Object.defineProperty(exports, "TrackPlayer", {
  enumerable: true,
  get: function () {
    return _NativeTrackPlayer.default;
  }
});
exports.emitter = void 0;
var _reactNative = require("react-native");
var _NativeTrackPlayer = _interopRequireDefault(require("./NativeTrackPlayer.js"));
function _interopRequireDefault(e) { return e && e.__esModule ? e : { default: e }; }
/**
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */

const emitter = exports.emitter = new _reactNative.NativeEventEmitter(_reactNative.Platform.OS === 'android' ? undefined : _NativeTrackPlayer.default);
//# sourceMappingURL=trackPlayerModule.js.map