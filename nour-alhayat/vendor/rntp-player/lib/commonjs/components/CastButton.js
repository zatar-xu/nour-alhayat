"use strict";

Object.defineProperty(exports, "__esModule", {
  value: true
});
exports.CastButton = CastButton;
var _react = _interopRequireDefault(require("react"));
var _reactNative = require("react-native");
function _interopRequireDefault(e) { return e && e.__esModule ? e : { default: e }; }
/**
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */

const NativeCastButton = _reactNative.Platform.OS === 'android' ? (0, _reactNative.requireNativeComponent)('TrackPlayerCastButton') : null;
function CastButton(props) {
  if (!NativeCastButton) return null;
  return /*#__PURE__*/_react.default.createElement(NativeCastButton, props);
}
//# sourceMappingURL=CastButton.js.map