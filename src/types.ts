export type SpecialDay = {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  emoji: string;
  note: string;
  photoUri?: string;
  repeatYearly: boolean;
  remind: boolean;
  remindDaysBefore: number;
  updatedAt: number; // ms epoch, used to merge edits from two phones
  deleted?: boolean; // tombstone so deletions sync too
  photoRef?: string; // path of the ORIGINAL photo in the GitHub data repo
  thumbRef?: string; // path of the small preview in the GitHub data repo
};

export type Features = {
  repeatYearly: boolean;
  reminders: boolean;
  photosNotes: boolean;
  countdown: boolean;
  daysTogether: boolean;
};

export type Settings = {
  yourName: string;
  partnerName: string;
  togetherSince: string; // YYYY-MM-DD or ''
  sharedUpdatedAt: number;
  accent: string;
  features: Features;
  github: { repo: string; token: string }; // stays on this device, never synced
};

export const DEFAULT_SETTINGS: Settings = {
  yourName: '',
  partnerName: '',
  togetherSince: '',
  sharedUpdatedAt: 0,
  github: { repo: '', token: '' },
  accent: '#E85D75',
  features: {
    repeatYearly: true,
    reminders: true,
    photosNotes: true,
    countdown: true,
    daysTogether: true,
  },
};
