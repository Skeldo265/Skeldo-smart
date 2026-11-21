import AsyncStorage from "@react-native-async-storage/async-storage";

const KEY = "study-planner-state-v1";
export const DEFAULT_STATE = {
  settings: { serverUrl: "http://192.168.1.10:3000", wake: "06:30", sleep: "22:30", leadMinutes: 10, sessionLength: 50, breakLength: 10 },
  program: "",
  classes: [],
  routines: [],
  goals: "",
  events: [],
};

export async function loadState() {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return DEFAULT_STATE;
    const saved = JSON.parse(raw);
    return { ...DEFAULT_STATE, ...saved, settings: { ...DEFAULT_STATE.settings, ...saved.settings } };
  } catch { return DEFAULT_STATE; }
}
export const saveState = (s) => AsyncStorage.setItem(KEY, JSON.stringify(s)).catch(() => {});
