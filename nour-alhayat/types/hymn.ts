export type HymnVideo = {
  videoId: string;
  title: string;
  channelTitle: string;
  thumbnail: string;
  publishedAt: string;
  duration?: string;
};

export type HymnSearchResult = {
  query: string;
  results: HymnVideo[];
  fetchedAt: number;
  nextPageToken?: string;
};

export type DownloadedHymn = {
  videoId: string;
  title: string;
  channelTitle: string;
  thumbnail: string;
  type: 'video' | 'audio';
  localUri: string;
  downloadedAt: number;
  sizeBytes?: number;
};

export type HymnPlaylist = {
  id: string;
  name: string;
  description?: string;
  items: HymnVideo[];
  createdAt: number;
  updatedAt: number;
};
