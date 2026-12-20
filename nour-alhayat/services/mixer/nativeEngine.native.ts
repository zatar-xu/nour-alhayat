import NativeProfessionalAudio from '../../specs/NativeProfessionalAudio';
import type {ProfessionalAudioNative} from './nativeEngine';

// Codegen exposes a nullable lookup type even though the native module is a required
// part of the custom development build. Keep the direct registry lookup in the spec
// for Codegen and narrow the adapter boundary once, rather than spreading null checks
// through every mixer call site.
export const professionalAudioEngine = NativeProfessionalAudio as ProfessionalAudioNative;
