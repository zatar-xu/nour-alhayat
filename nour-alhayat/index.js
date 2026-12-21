// Keep the entrypoint limited to Expo Router.  Loading the custom TurboModule
// here made a missing/initialising native TrackPlayer module terminate the
// process before React mounted, which surfaced as Android "keep closing".
// Audio is bootstrapped after the root view mounts by services/audioBootstrap.
require('expo-router/entry');
