"use strict";

Object.defineProperty(exports, "__esModule", {
  value: true
});
exports.PlayerCommand = void 0;
/**
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */
let PlayerCommand = exports.PlayerCommand = /*#__PURE__*/function (PlayerCommand) {
  PlayerCommand["Seek"] = "seek";
  PlayerCommand["PlayPause"] = "playPause";
  PlayerCommand["Next"] = "next";
  PlayerCommand["Previous"] = "previous";
  PlayerCommand["Stop"] = "stop";
  PlayerCommand["SkipForward"] = "skipForward";
  PlayerCommand["SkipBackward"] = "skipBackward";
  return PlayerCommand;
}({});
/**
 * Defines who handles remote control button presses.
 * - 'native': Native player handles all commands immediately (default, recommended).
 *   Works without JS, including Android Auto / CarPlay (via persisted session config).
 * - 'js': JS event handler decides what happens — native does not perform the action.
 *   Requires a running RN runtime (`addEventListener` / `registerBackgroundEventHandler`).
 *   Not suitable for in-car-only paths where JS does not run.
 * - 'hybrid': Native handles by default, but specific commands can be overridden to JS
 * @deprecated Use registerRemoteHandlers. Removed in 6.0.
 */
/**
 * Per-command handling override. Only used when RemoteControlHandling is 'hybrid'.
 * @deprecated Use registerRemoteHandlers. Removed in 6.0.
 */
//# sourceMappingURL=PlayerCommand.js.map