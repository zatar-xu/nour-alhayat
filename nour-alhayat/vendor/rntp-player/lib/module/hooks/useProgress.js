"use strict";

/**
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */

import { useEffect, useState } from 'react';
import * as TrackPlayer from "../audio.js";
/**
 * Returns the current playback progress, polling at the given interval.
 * @param updateInterval Polling interval in seconds (default: 1)
 */
export function useProgress(updateInterval = 1) {
  const [progress, setProgress] = useState(() => TrackPlayer.getProgress());
  useEffect(() => {
    const id = setInterval(() => {
      setProgress(TrackPlayer.getProgress());
    }, updateInterval * 1000);
    return () => clearInterval(id);
  }, [updateInterval]);
  return progress;
}
//# sourceMappingURL=useProgress.js.map