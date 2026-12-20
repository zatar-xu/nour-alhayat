"use strict";

Object.defineProperty(exports, "__esModule", {
  value: true
});
exports.AirPlayButton = AirPlayButton;
var _react = _interopRequireDefault(require("react"));
var _reactNative = require("react-native");
function _interopRequireDefault(e) { return e && e.__esModule ? e : { default: e }; }
/**
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */

const NativeAirPlayButton = _reactNative.Platform.OS === 'ios' ? (0, _reactNative.requireNativeComponent)('AirPlayButton') : null;
function AirPlayButton(props) {
  if (!NativeAirPlayButton) return null;
  return /*#__PURE__*/_react.default.createElement(NativeAirPlayButton, props);
}
//# sourceMappingURL=AirPlayButton.js.map