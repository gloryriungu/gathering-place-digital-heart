export const QUICK_ANNOUNCEMENT_ID = "4b184430-3141-4f36-a715-f82236f7772a";

export const isQuickAnnouncementVisible = (enabled: boolean, message: string) =>
  enabled && message.trim().length > 0;

export const validateQuickAnnouncement = (enabled: boolean, message: string) =>
  enabled && !message.trim() ? "Enter an announcement before turning the banner on." : null;