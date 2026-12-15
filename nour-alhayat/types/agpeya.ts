export type AgpeyaHourId = 'prime' | 'terce' | 'sext' | 'none' | 'vespers' | 'compline' | 'midnight';

export type AgpeyaHourMeta = {
  id: AgpeyaHourId;
  nameAr: string;
  nameEn: string;
  timeLabelAr: string;
  startHour: number;
  icon: string;
  themeColor: string;
};

export type AgpeyaSection = {
  type: 'prayer' | 'psalm' | 'gospel' | 'litanies' | 'introduction' | 'conclusion';
  titleAr?: string;
  content: string;
  reference?: string;
  order: number;
};

export type AgpeyaHourContent = {
  hourId: AgpeyaHourId;
  hourNameAr: string;
  sections: AgpeyaSection[];
  fetchedAt: number;
  source: 'coptic.io' | 'bundled';
};

export type AgpeyaMidnightWatch = 1 | 2 | 3;
