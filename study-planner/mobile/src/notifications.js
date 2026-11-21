import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { toMin } from "./time";

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

export async function ensurePermission() {
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("schedule", { name: "Schedule reminders", importance: Notifications.AndroidImportance.HIGH });
  }
  const cur = await Notifications.getPermissionsAsync();
  if (cur.granted) return true;
  return (await Notifications.requestPermissionsAsync()).granted;
}

// Our day: 0=Mon..6=Sun. Expo weekday: 1=Sun..7=Sat.
const expoWeekday = (d) => ((d + 1) % 7) + 1;

// Weekly repeating reminder for every event, `lead` minutes before it starts.
export async function scheduleAll(events, lead = 10) {
  if (!(await ensurePermission())) return 0;
  await Notifications.cancelAllScheduledNotificationsAsync();
  let n = 0;
  for (const e of events) {
    if (e.type === "break") continue; // skip noisy break reminders
    let day = e.day;
    let m = toMin(e.start) - lead;
    if (m < 0) { m += 1440; day = (day + 6) % 7; }
    try {
      await Notifications.scheduleNotificationAsync({
        content: { title: e.title, body: lead ? `Starts in ${lead} min (${e.start}–${e.end})` : `Starting now (${e.start}–${e.end})`, sound: true },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
          weekday: expoWeekday(day), hour: Math.floor(m / 60), minute: m % 60, channelId: "schedule",
        },
      });
      n++;
    } catch {}
  }
  return n;
}
