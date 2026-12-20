"use strict";

/**
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */

import React from 'react';
import { Platform, requireNativeComponent } from 'react-native';
const NativeCastButton = Platform.OS === 'android' ? requireNativeComponent('TrackPlayerCastButton') : null;
export function CastButton(props) {
  if (!NativeCastButton) return null;
  return /*#__PURE__*/React.createElement(NativeCastButton, props);
}
//# sourceMappingURL=CastButton.js.map