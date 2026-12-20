"use strict";

Object.defineProperty(exports, "__esModule", {
  value: true
});
exports.headlessDataToBackgroundEvent = headlessDataToBackgroundEvent;
/**
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */

function headlessDataToBackgroundEvent(data) {
  const {
    event,
    payload
  } = data;
  if (!payload || !Object.keys(payload).length) {
    return {
      type: event
    };
  }
  return {
    type: event,
    ...payload
  };
}
//# sourceMappingURL=backgroundEvents.js.map