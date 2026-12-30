import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { nextOccurrence, yearsSince } from './dates';
import { Settings, SpecialDay } from './types';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export async function ensurePermission(): Promise<boolean> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'Special days',
      importance: Notifications.AndroidImportance.HIGH,
    });
  }
  const cur = await Notifications.getPermissionsAsync();
  if (cur.granted) return true;
  const req = await Notifications.requestPermissionsAsync();
  return req.granted;
}

/**
 * Android has no yearly repeating trigger, so for every event we schedule the *next*
 * occurrence as a one-off and re-run this whenever the app opens or data changes.
 */
export async function rescheduleAll(events: SpecialDay[], settings: Settings) {
  if (Platform.OS === 'web') return; // browsers can't schedule local notifications
  await Notifications.cancelAllScheduledNotificationsAsync();
  if (!settings.features.reminders) return;
  if (!(await ensurePermission())) return;

  const now = new Date();
  for (const ev of events) {
    if (!ev.remind) continue;
    const next = nextOccurrence(ev, settings.features.repeatYearly);
    if (!next) continue;

    const plans: { at: Date; body: string }[] = [];
    const onDay = new Date(next.getFullYear(), next.getMonth(), next.getDate(), 9, 0);
    const yrs = yearsSince(ev, next);
    const suffix = ev.repeatYearly && settings.features.repeatYearly && yrs > 0 ? ` (${yrs} year${yrs > 1 ? 's' : ''})` : '';
    plans.push({ at: onDay, body: `Today is ${ev.title}${suffix} ${ev.emoji}` });
    if (ev.remindDaysBefore > 0) {
      const before = new Date(onDay);
      before.setDate(before.getDate() - ev.remindDaysBefore);
      plans.push({
        at: before,
        body: `${ev.title} is in ${ev.remindDaysBefore} day${ev.remindDaysBefore > 1 ? 's' : ''} ${ev.emoji}`,
      });
    }
    for (const p of plans) {
      if (p.at <= now) continue;
      await Notifications.scheduleNotificationAsync({
        content: { title: 'Our Days 💕', body: p.body },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: p.at, channelId: 'default' },
      });
    }
  }
}
