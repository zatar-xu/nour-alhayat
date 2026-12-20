/**
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */

export enum PlaybackState {
  Idle = 'idle',
  Ready = 'ready',
  Buffering = 'buffering',
  Ended = 'ended',
  Error = 'error',
}

export interface PlaybackStateChangedEvent {
  state: PlaybackState;
}
