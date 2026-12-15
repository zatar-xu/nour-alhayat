import { AgpeyaHourId } from '@/types/agpeya';

/** روابط MP3 الفعلية من فهرس الأجبية المسموعة في St-Takla.org. */
export const AGPEYA_AUDIO_URLS: Record<AgpeyaHourId, string> = {
  prime: 'https://st-takla.org/Multimedia/00-St-Takla.org_Coptic-Audio-Files/06-Arabic-Agbeya-Book-of-Prayers/Avva-Antonious-Team/St-Takla.org__Agbeya_01-Baker.mp3',
  terce: 'https://st-takla.org/Multimedia/00-St-Takla.org_Coptic-Audio-Files/06-Arabic-Agbeya-Book-of-Prayers/Avva-Antonious-Team/St-Takla.org__Agbeya_02-El-Talta.mp3',
  sext: 'https://st-takla.org/Multimedia/00-St-Takla.org_Coptic-Audio-Files/06-Arabic-Agbeya-Book-of-Prayers/Avva-Antonious-Team/St-Takla.org__Agbeya_03-El-Satta.mp3',
  none: 'https://st-takla.org/Multimedia/00-St-Takla.org_Coptic-Audio-Files/06-Arabic-Agbeya-Book-of-Prayers/Avva-Antonious-Team/St-Takla.org__Agbeya_04-El-Tas3a.mp3',
  vespers: 'https://st-takla.org/Multimedia/00-St-Takla.org_Coptic-Audio-Files/06-Arabic-Agbeya-Book-of-Prayers/Avva-Antonious-Team/St-Takla.org__Agbeya_05-El-Ghoroob.mp3',
  compline: 'https://st-takla.org/Multimedia/00-St-Takla.org_Coptic-Audio-Files/06-Arabic-Agbeya-Book-of-Prayers/Avva-Antonious-Team/St-Takla.org__Agbeya_06-El-Noum.mp3',
  midnight: 'https://st-takla.org/Multimedia/00-St-Takla.org_Coptic-Audio-Files/06-Arabic-Agbeya-Book-of-Prayers/Avva-Antonious-Team/St-Takla.org__Agbeya_07-Nos-El-Leil.mp3',
};

export function getAgpeyaAudioUrl(hourId: AgpeyaHourId): string {
  return AGPEYA_AUDIO_URLS[hourId];
}
