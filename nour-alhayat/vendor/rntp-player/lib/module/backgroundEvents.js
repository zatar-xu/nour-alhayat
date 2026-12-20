"use strict";

/**
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */

export function headlessDataToBackgroundEvent(data) {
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