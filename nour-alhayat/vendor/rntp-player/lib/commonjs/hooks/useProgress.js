"use strict";

Object.defineProperty(exports, "__esModule", {
  value: true
});
exports.useProgress = useProgress;
var _react = require("react");
var TrackPlayer = _interopRequireWildcard(require("../audio.js"));
function _interopRequireWildcard(e, t) { if ("function" == typeof WeakMap) var r = new WeakMap(), n = new WeakMap(); return (_interopRequireWildcard = function (e, t) { if (!t && e && e.__esModule) return e; var o, i, f = { __proto__: null, default: e }; if (null === e || "object" != typeof e && "function" != typeof e) return f; if (o = t ? n : r) { if (o.has(e)) return o.get(e); o.set(e, f); } for (const t in e) "default" !== t && {}.hasOwnProperty.call(e, t) && ((i = (o = Object.defineProperty) && Object.getOwnPropertyDescriptor(e, t)) && (i.get || i.set) ? o(f, t, i) : f[t] = e[t]); return f; })(e, t); }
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