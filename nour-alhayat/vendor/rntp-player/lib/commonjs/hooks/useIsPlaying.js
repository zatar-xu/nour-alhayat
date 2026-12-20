"use strict";

Object.defineProperty(exports, "__esModule", {
  value: true
});
exports.useIsPlaying = useIsPlaying;
var _react = require("react");
var _reactNative = require("react-native");
var TrackPlayer = _interopRequireWildcard(require("../audio.js"));
var _index = require("../events/index.js");
function _interopRequireWildcard(e, t) { if ("function" == typeof WeakMap) var r = new WeakMap(), n = new WeakMap(); return (_interopRequireWildcard = function (e, t) { if (!t && e && e.__esModule) return e; var o, i, f = { __proto__: null, default: e }; if (null === e || "object" != typeof e && "function" != typeof e) return f; if (o = t ? n : r) { if (o.has(e)) return o.get(e); o.set(e, f); } for (const t in e) "default" !== t && {}.hasOwnProperty.call(e, t) && ((i = (o = Object.defineProperty) && Object.getOwnPropertyDescriptor(e, t)) && (i.get || i.set) ? o(f, t, i) : f[t] = e[t]); return f; })(e, t); }
/**
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */

/**
 * Returns whether the player is currently producing audio output.
 */
function useIsPlaying() {
  const [playing, setPlaying] = (0, _react.useState)(() => TrackPlayer.isPlaying());
  (0, _react.useEffect)(() => {
    const sub = TrackPlayer.addEventListener(_index.Event.IsPlayingChanged, event => {
      setPlaying(event.playing);
    });
    // Re-read native state on foreground to cover events dropped while no JS
    // runtime existed and apps that register a background handler.
    const appStateSub = _reactNative.AppState.addEventListener('change', status => {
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