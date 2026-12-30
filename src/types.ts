export type Photo = {
  id: string;
  uri?: string; // small preview (data URL), kept on this device only
  ref?: string; // path of the ORIGINAL file in the GitHub data repo
  thumbRef?: string; // path of the preview in the GitHub data repo
};

export type SpecialDay = {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  emoji: string;
  note: string;
  photos: Photo[];
  repeatYearly: boolean;
  remind: boolean;
  remindDaysBefore: number;
  updatedAt: number; // ms epoch, used to merge edits from two phones
  deleted?: boolean; // tombstone so deletions sync too
  createdBy?: string; // name of the person who added it
  createdAt?: number;
  updatedBy?: string; // name of the person who last edited it
};

export type Idea = {
  id: string;
  text: string;
  kind: 'bucket' | 'date';
  done: boolean;
  updatedAt: number;
  deleted?: boolean;
  by?: string; // who added it
};

export type Features = {
  repeatYearly: boolean;
  reminders: boolean;
  photosNotes: boolean;
  countdown: boolean;
  daysTogether: boolean;
  memories: boolean;
  ideas: boolean;
  recap: boolean;
};

export type Settings = {
  yourName: string;
  partnerName: string;
  togetherSince: string; // YYYY-MM-DD or ''
  accent: string;
  features: Features;
  github: { repo: string; token: string }; // stays on this device, never synced
  lock: { enabled: boolean; salt: string; hash: string; biometrics: boolean }; // this device only
};

export const DEFAULT_SETTINGS: Settings = {
  yourName: '',
  partnerName: '',
  togetherSince: '',
  github: { repo: '', token: '' },
  lock: { enabled: false, salt: '', hash: '', biometrics: false },
  accent: '#E85D75',
  features: {
    repeatYearly: true,
    reminders: true,
    photosNotes: true,
    countdown: true,
    daysTogether: true,
    memories: true,
    ideas: true,
    recap: true,
  },
};
