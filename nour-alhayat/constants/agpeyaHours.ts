import { AgpeyaHourMeta } from '@/types/agpeya';

export const AGPEYA_HOURS: AgpeyaHourMeta[] = [
  { id: 'prime', nameAr: 'صلاة باكر', nameEn: 'Prime', timeLabelAr: 'الساعة الأولى (6 صباحاً)', startHour: 6, icon: 'sunny-outline', themeColor: '#E8B84B' },
  { id: 'terce', nameAr: 'صلاة الثالثة', nameEn: 'Terce', timeLabelAr: 'الساعة الثالثة (9 صباحاً)', startHour: 9, icon: 'partly-sunny-outline', themeColor: '#7BAFA8' },
  { id: 'sext', nameAr: 'صلاة السادسة', nameEn: 'Sext', timeLabelAr: 'الساعة السادسة (12 ظهراً)', startHour: 12, icon: 'sunny', themeColor: '#D4B87D' },
  { id: 'none', nameAr: 'صلاة التاسعة', nameEn: 'None', timeLabelAr: 'الساعة التاسعة (3 عصراً)', startHour: 15, icon: 'cloud-outline', themeColor: '#8FA5A3' },
  { id: 'vespers', nameAr: 'صلاة الغروب', nameEn: 'Vespers', timeLabelAr: 'الساعة الحادية عشرة (6 مساءً)', startHour: 18, icon: 'moon-outline', themeColor: '#6B7B8C' },
  { id: 'compline', nameAr: 'صلاة النوم', nameEn: 'Compline', timeLabelAr: 'الساعة الثانية عشرة (9 مساءً)', startHour: 21, icon: 'bed-outline', themeColor: '#4A5568' },
  { id: 'midnight', nameAr: 'صلاة منتصف الليل', nameEn: 'Midnight', timeLabelAr: 'الساعة الثالثة (3 فجراً)', startHour: 3, icon: 'moon', themeColor: '#2D3748' },
];

const CHRONOLOGICAL_HOURS: AgpeyaHourMeta[] = [
  AGPEYA_HOURS[0], AGPEYA_HOURS[1], AGPEYA_HOURS[2], AGPEYA_HOURS[3], AGPEYA_HOURS[4], AGPEYA_HOURS[5], AGPEYA_HOURS[6],
];

export function getCurrentAgpeyaHour(date = new Date()): AgpeyaHourMeta {
  const hour = date.getHours();
  if (hour < 3) return AGPEYA_HOURS.find((meta) => meta.id === 'midnight') as AgpeyaHourMeta;
  return CHRONOLOGICAL_HOURS.reduce((current, meta) => hour >= meta.startHour ? meta : current, CHRONOLOGICAL_HOURS[6]);
}

export function getNextAgpeyaHour(date = new Date()): AgpeyaHourMeta {
  const current = getCurrentAgpeyaHour(date);
  const index = CHRONOLOGICAL_HOURS.findIndex((meta) => meta.id === current.id);
  return CHRONOLOGICAL_HOURS[(index + 1) % CHRONOLOGICAL_HOURS.length];
}
