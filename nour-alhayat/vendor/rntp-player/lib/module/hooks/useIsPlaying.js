"use strict";

/**
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */

import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import * as TrackPlayer from "../audio.js";
import { Event } from "../events/index.js";

/**
 * Returns whether the player is currently producing audio output.
 */
export function useIsPlaying() {
  const [playing, setPlaying] = useState(() => TrackPlayer.isPlaying());
  useEffect(() => {
    const sub = TrackPlayer.addEventListener(Event.IsPlayingChanged, event => {
      setPlaying(event.playing);
    });
    // Re-read native state on foreground to cover events dropped while no JS
    // runtime existed and apps that register a background handler.
    const appStateSub = AppState.addEventListener('change', status => {
      if (status === 'active') setPlaying(TrackPlayer.isPlaying());
    });
    return () => {
      sub.remove();
      appStateSub.remove();
    };
  }, []);
  return playing;
}
//# sourceMappingURL=useIsPlaying.js.map