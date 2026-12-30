import React, { useEffect, useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { loadState, saveState } from "./src/storage";
import { scheduleAll } from "./src/notifications";
import SetupScreen from "./src/SetupScreen";
import ScheduleScreen from "./src/ScheduleScreen";

export default function App() {
  const [state, setState] = useState(null);
  const [tab, setTab] = useState("schedule");

  useEffect(() => {
    loadState().then((s) => { setState(s); if (!s.events.length) setTab("setup"); });
  }, []);

  if (!state) return <View style={st.center}><ActivityIndicator size="large" color="#4F46E5" /></View>;

  // Merge a patch into state, persist locally, optionally re-schedule notifications.
  const update = (patch, notify = false) => {
    const next = { ...state, ...patch };
    setState(next);
    saveState(next);
    if (notify) scheduleAll(next.events, next.settings.leadMinutes).catch(() => {});
  };

  return (
    <SafeAreaProvider>
      <SafeAreaView style={st.root}>
        <StatusBar style="dark" />
        <View style={st.body}>
          {tab === "schedule"
            ? <ScheduleScreen state={state} update={update} />
            : <SetupScreen state={state} update={update} done={() => setTab("schedule")} />}
        </View>
        <View style={st.tabs}>
          {[["schedule", "📅 Schedule"], ["setup", "⚙️ Setup"]].map(([k, label]) => (
            <TouchableOpacity key={k} style={st.tab} onPress={() => setTab(k)}>
              <Text style={[st.tabText, tab === k && st.tabActive]}>{label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F8FAFC" },
  body: { flex: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  tabs: { flexDirection: "row", borderTopWidth: 1, borderColor: "#E2E8F0", backgroundColor: "#fff" },
  tab: { flex: 1, padding: 14, alignItems: "center" },
  tabText: { fontSize: 15, color: "#64748B" },
  tabActive: { color: "#4F46E5", fontWeight: "700" },
});
