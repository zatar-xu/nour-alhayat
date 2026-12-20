"use strict";

Object.defineProperty(exports, "__esModule", {
  value: true
});
exports.OutputDeviceButton = OutputDeviceButton;
var _react = _interopRequireDefault(require("react"));
var _reactNative = require("react-native");
var _AirPlayButton = require("./AirPlayButton");
var _CastButton = require("./CastButton");
function _interopRequireDefault(e) { return e && e.__esModule ? e : { default: e }; }
/**
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */

function OutputDeviceButton(props) {
  if (_reactNative.Platform.OS === 'ios') return /*#__PURE__*/_react.default.createElement(_AirPlayButton.AirPlayButton, props);
  if (_reactNative.Platform.OS === 'android') return /*#__PURE__*/_react.default.createElement(_CastButton.CastButton, props);
  return null;
}
//# sourceMappingURL=OutputDeviceButton.js.map