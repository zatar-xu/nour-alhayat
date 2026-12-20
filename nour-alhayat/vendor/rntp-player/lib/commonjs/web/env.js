"use strict";

Object.defineProperty(exports, "__esModule", {
  value: true
});
exports.IS_DEV = void 0;
/**
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */

const IS_DEV = exports.IS_DEV = typeof __DEV__ !== 'undefined' ? __DEV__ : typeof process !== 'undefined' && process.env != null && process.env.NODE_ENV !== 'production';
//# sourceMappingURL=env.js.map