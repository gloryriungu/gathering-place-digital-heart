export const isPublicWatchSectionVisible = (isLive: boolean, youtubeUrl: string): boolean =>
  isLive && youtubeUrl.trim().length > 0;