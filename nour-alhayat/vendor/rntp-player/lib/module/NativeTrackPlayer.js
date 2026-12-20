"use strict";

/**
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */

import { Platform, TurboModuleRegistry } from 'react-native';
function getNativeModule() {
  try {
    return TurboModuleRegistry.getEnforcing('TrackPlayer');
  } catch (error) {
    if (Platform.OS === 'web') {
      throw new Error('@nour/rntp-player: the native TurboModule was requested on web. Your bundler ' + "isn't resolving `.web.ts` platform extensions, so it picked the native " + 'module instead of the web implementation. Configure resolve extensions ' + "(e.g. ['.web.tsx', '.web.ts', '.web.js', ...]) — see the web installation docs.");
    }
    throw error;
  }
}
export default getNativeModule();
//# sourceMappingURL=NativeTrackPlayer.js.map