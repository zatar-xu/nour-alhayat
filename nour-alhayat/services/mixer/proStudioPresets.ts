export type ProStudioPreset = {
  id: string;
  name: string;
  subtitle: string;
  reverb: number;
  delay: number;
  compressor: number;
  stereoWidth: number;
  presence: number;
  deReverb: boolean;
  deReverbAmount: number;
  saturation: number;
  noiseReduction: boolean;
};

/** Musical starting points. Every value is sent to the native JUCE graph. */
export const PRO_STUDIO_PRESETS: ProStudioPreset[] = [
  { id: 'cathedral', name: 'كاتدرائية واسعة', subtitle: 'ذيل طويل وفضاء احتفالي', reverb: 0.82, delay: 0.18, compressor: 0.42, stereoWidth: 1.35, presence: 1.5, deReverb: false, deReverbAmount: 0, saturation: 0.08, noiseReduction: false },
  { id: 'monastery', name: 'صدى الدير', subtitle: 'غرفة حجرية دافئة وواضحة', reverb: 0.62, delay: 0.1, compressor: 0.5, stereoWidth: 1.12, presence: 2.2, deReverb: false, deReverbAmount: 0, saturation: 0.12, noiseReduction: true },
  { id: 'choir', name: 'جوقة جماعية', subtitle: 'اتساع متوازن ووضوح للمرنمين', reverb: 0.48, delay: 0.06, compressor: 0.58, stereoWidth: 1.5, presence: 1.2, deReverb: false, deReverbAmount: 0, saturation: 0.04, noiseReduction: false },
  { id: 'concert', name: 'حفلة وترانيم حية', subtitle: 'حضور أمامي وطاقة مسرحية', reverb: 0.34, delay: 0.22, compressor: 0.68, stereoWidth: 1.25, presence: 3, deReverb: false, deReverbAmount: 0, saturation: 0.18, noiseReduction: false },
  { id: 'vocal', name: 'إبراز صوت المرنم', subtitle: 'Presence وDe-verb للصوت الأمامي', reverb: 0.2, delay: 0.04, compressor: 0.72, stereoWidth: 1, presence: 4, deReverb: true, deReverbAmount: 0.42, saturation: 0.1, noiseReduction: true },
  { id: 'clean', name: 'تسجيل نظيف', subtitle: 'أقل معالجة وشفافية أعلى', reverb: 0.08, delay: 0, compressor: 0.25, stereoWidth: 1, presence: 0.5, deReverb: true, deReverbAmount: 0.25, saturation: 0, noiseReduction: true },
];

export function getProStudioPreset(id: string): ProStudioPreset {
  return PRO_STUDIO_PRESETS.find((preset) => preset.id === id) ?? PRO_STUDIO_PRESETS[0];
}
