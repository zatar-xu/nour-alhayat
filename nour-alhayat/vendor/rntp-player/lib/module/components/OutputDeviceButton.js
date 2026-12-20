"use strict";

/**
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */

import React from 'react';
import { Platform } from 'react-native';
import { AirPlayButton } from './AirPlayButton';
import { CastButton } from './CastButton';
export function OutputDeviceButton(props) {
  if (Platform.OS === 'ios') return /*#__PURE__*/React.createElement(AirPlayButton, props);
  if (Platform.OS === 'android') return /*#__PURE__*/React.createElement(CastButton, props);
  return null;
}
//# sourceMappingURL=OutputDeviceButton.js.map