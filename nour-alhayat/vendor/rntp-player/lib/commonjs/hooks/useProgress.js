"use strict";

Object.defineProperty(exports, "__esModule", {
  value: true
});
exports.useProgress = useProgress;
var _react = require("react");
var TrackPlayer = _interopRequireWildcard(require("../audio.js"));
var cache;
function _interopRequireWildcard(e, t) { if (!t && e && e.__esModule) return e; var r, c, a = Object.defineProperty, n = { __proto__: null, default: e }; if (Object(e) !== e) return n; if (cache || "function" != typeof WeakMap || (cache = new WeakMap()), cache) { if (cache.has(e)) return cache.get(e); cache.set(e, n); } for (c in e) "default" !== c && {}.hasOwnProperty.call(e, c) && ((r = a && Object.getOwnPropertyDescriptor(e, c)) && (r.get || r.set) ? a(n, c, r) : n[c] = e[c]); return n; }
/**
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */

/**
 * Returns the current playback progress, polling at the given interval.
 * @param updateInterval Polling interval in seconds (default: 1)
 */
function useProgress(updateInterval = 1) {
  const [progress, setProgress] = (0, _react.useState)(() => TrackPlayer.getProgress());
  (0, _react.useEffect)(() => {
    const id = setInterval(() => {
      setProgress(TrackPlayer.getProgress());
    }, updateInterval * 1000);
    return () => clearInterval(id);
  }, [updateInterval]);
  return progress;
}
//# sourceMappingURL=useProgress.js.map