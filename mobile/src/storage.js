import AsyncStorage from "@react-native-async-storage/async-storage";

const KEY = "study-planner-state-v1";
const newId = () => "d" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const DEFAULT_STATE = {
  deviceId: "",
  settings: { wake: "06:30", sleep: "22:30", leadMinutes: 10, sessionLength: 50, breakLength: 10 },
  program: "",
  classes: [],
  routines: [],
  goals: "",
  events: [],
  samples: [],
  model: null,
};

export async function loadState() {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) { const s0 = { ...DEFAULT_STATE, deviceId: newId() }; saveState(s0); return s0; }
    const saved = JSON.parse(raw);
    const merged = { ...DEFAULT_STATE, ...saved, settings: { ...DEFAULT_STATE.settings, ...saved.settings } };
    if (!merged.deviceId) { merged.deviceId = newId(); saveState(merged); }
    return merged;
  } catch { return DEFAULT_STATE; }
}
export const saveState = (s) => AsyncStorage.setItem(KEY, JSON.stringify(s)).catch(() => {});
