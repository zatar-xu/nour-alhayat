"use strict";

Object.defineProperty(exports, "__esModule", {
  value: true
});
exports.useActiveMediaItem = useActiveMediaItem;
var _react = require("react");
var _reactNative = require("react-native");
var TrackPlayer = _interopRequireWildcard(require("../audio.js"));
var _index = require("../events/index.js");
var cache;
function _interopRequireWildcard(e, t) { if (!t && e && e.__esModule) return e; var r, c, a = Object.defineProperty, n = { __proto__: null, default: e }; if (Object(e) !== e) return n; if (cache || "function" != typeof WeakMap || (cache = new WeakMap()), cache) { if (cache.has(e)) return cache.get(e); cache.set(e, n); } for (c in e) "default" !== c && {}.hasOwnProperty.call(e, c) && ((r = a && Object.getOwnPropertyDescriptor(e, c)) && (r.get || r.set) ? a(n, c, r) : n[c] = e[c]); return n; }
/**
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */

/**
 * Active media item; refreshes on {@link Event.MediaItemTransition} and
 * {@link Event.MediaMetadataChanged} (after native merges stream metadata).
 */
function useActiveMediaItem() {
  const [item, setItem] = (0, _react.useState)(() => TrackPlayer.getActiveMediaItem());
  (0, _react.useEffect)(() => {
    const transitionSub = TrackPlayer.addEventListener(_index.Event.MediaItemTransition, event => {
      setItem(event.item);
    });
    const metadataSub = TrackPlayer.addEventListener(_index.Event.MediaMetadataChanged, () => {
      setItem(TrackPlayer.getActiveMediaItem());
    });
    // Re-read native state on foreground to cover events dropped while no JS
    // runtime existed and apps that register a background handler.
    const appStateSub = _reactNative.AppState.addEventListener('change', status => {
      if (status === 'active') setItem(TrackPlayer.getActiveMediaItem());
    });
    return () => {
      transitionSub.remove();
      metadataSub.remove();
      appStateSub.remove();
    };
  }, []);
  return item;
}
//# sourceMappingURL=useActiveMediaItem.js.map