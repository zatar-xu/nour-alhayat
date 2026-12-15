export type BibleTestament = 'OT' | 'NT';

export type BibleBook = {
  id: string;
  name: string;
  nameEn: string;
  testament: BibleTestament;
  chapterCount: number;
};

export type BibleVerse = { number: number; text: string };

export type BibleChapter = {
  bookId: string;
  bookName: string;
  chapter: number;
  verses: BibleVerse[];
  versionId: string;
  fetchedAt: number;
};
