"use strict";

Object.defineProperty(exports, "__esModule", {
  value: true
});
var _exportNames = {
  AirPlayButton: true,
  CastButton: true,
  OutputDeviceButton: true
};
Object.defineProperty(exports, "AirPlayButton", {
  enumerable: true,
  get: function () {
    return _AirPlayButton.AirPlayButton;
  }
});
Object.defineProperty(exports, "CastButton", {
  enumerable: true,
  get: function () {
    return _CastButton.CastButton;
  }
});
Object.defineProperty(exports, "OutputDeviceButton", {
  enumerable: true,
  get: function () {
    return _OutputDeviceButton.OutputDeviceButton;
  }
});
exports.default = void 0;
var TrackPlayer = _interopRequireWildcard(require("./audio.js"));
var _index = require("./interfaces/index.js");
Object.keys(_index).forEach(function (key) {
  if (key === "default" || key === "__esModule") return;
  if (Object.prototype.hasOwnProperty.call(_exportNames, key)) return;
  if (key in exports && exports[key] === _index[key]) return;
  Object.defineProperty(exports, key, {
    enumerable: true,
    get: function () {
      return _index[key];
    }
  });
});
var _index2 = require("./events/index.js");
Object.keys(_index2).forEach(function (key) {
  if (key === "default" || key === "__esModule") return;
  if (Object.prototype.hasOwnProperty.call(_exportNames, key)) return;
  if (key in exports && exports[key] === _index2[key]) return;
  Object.defineProperty(exports, key, {
    enumerable: true,
    get: function () {
      return _index2[key];
    }
  });
});
var _index3 = require("./hooks/index.js");
Object.keys(_index3).forEach(function (key) {
  if (key === "default" || key === "__esModule") return;
  if (Object.prototype.hasOwnProperty.call(_exportNames, key)) return;
  if (key in exports && exports[key] === _index3[key]) return;
  Object.defineProperty(exports, key, {
    enumerable: true,
    get: function () {
      return _index3[key];
    }
  });
});
var _AirPlayButton = require("./components/AirPlayButton");
var _CastButton = require("./components/CastButton");
var _OutputDeviceButton = require("./components/OutputDeviceButton.js");
function _interopRequireWildcard(e, t) { if ("function" == typeof WeakMap) var r = new WeakMap(), n = new WeakMap(); return (_interopRequireWildcard = function (e, t) { if (!t && e && e.__esModule) return e; var o, i, f = { __proto__: null, default: e }; if (null === e || "object" != typeof e && "function" != typeof e) return f; if (o = t ? n : r) { if (o.has(e)) return o.get(e); o.set(e, f); } for (const t in e) "default" !== t && {}.hasOwnProperty.call(e, t) && ((i = (o = Object.defineProperty) && Object.getOwnPropertyDescriptor(e, t)) && (i.get || i.set) ? o(f, t, i) : f[t] = e[t]); return f; })(e, t); }
/**
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */
var _default = exports.default = TrackPlayer;
//# sourceMappingURL=index.js.map