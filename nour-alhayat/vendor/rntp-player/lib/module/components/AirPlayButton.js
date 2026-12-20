"use strict";

/**
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */

import React from 'react';
import { Platform, requireNativeComponent } from 'react-native';
const NativeAirPlayButton = Platform.OS === 'ios' ? requireNativeComponent('AirPlayButton') : null;
export function AirPlayButton(props) {
  if (!NativeAirPlayButton) return null;
  return /*#__PURE__*/React.createElement(NativeAirPlayButton, props);
}
//# sourceMappingURL=AirPlayButton.js.map