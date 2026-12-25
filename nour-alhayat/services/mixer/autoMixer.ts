import { getHymnEffectsState } from '@/services/hymns/effectsPlayer';
import { getDefaultMixerState } from './engine';
import { loadPersistedMixerState } from './persistence';
import { ProfessionalMixerSession } from './professionalEngine';

// One native session owns the PCM bridge for the whole app. Playback must not
// wait for the mixer screen to mount: RNTP's Media3 AudioProcessor calls the
// same bridge on every decoded PCM buffer.
let session: ProfessionalMixerSession | null = null;
let hydrationStarted = false;

export function getAutoMixerSession(): ProfessionalMixerSession | null {
  if (session || hydrationStarted) return session;
  hydrationStarted = true;
  session = ProfessionalMixerSession.create();
  if (!session) return null;

  // Install a valid neutral/default graph synchronously. This makes the first
  // hymn audible through the mixer even before AsyncStorage hydration finishes.
  session.apply(getDefaultMixerState(), getHymnEffectsState());

  void loadPersistedMixerState(getDefaultMixerState()).then((state) => {
    // The persisted basic mixer state is applied after startup without
    // replacing the session or touching the playback transport.
    session?.apply(state, getHymnEffectsState());
  }).catch(() => {
    // Defaults are already active; a corrupt/unavailable preference must not
    // prevent hymn playback.
  });
  return session;
}

/** Warm the shared mixer before TrackPlayer starts decoding a hymn. */
export function warmAutoMixer(): void {
  try { void getAutoMixerSession(); } catch { /* optional native module */ }
}

