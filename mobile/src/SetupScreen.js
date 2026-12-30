import React, { useState } from "react";
import { ScrollView, View, Text, TextInput, TouchableOpacity, StyleSheet, Alert, ActivityIndicator } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import { parseTimetable } from "./engine/importers.js";
import { extractClasses } from "./engine/extractor.js";
import { planSchedule } from "./engine/scheduler.js";
import { scheduleAll } from "./notifications";
import { DAYS, normTime, uid, overlap, parseDays, sortEvents } from "./time";

export default function SetupScreen({ state, update, done }) {
  const { settings: S } = state;
  const [busy, setBusy] = useState("");
  const [rt, setRt] = useState({ title: "", start: "", end: "", days: "" });

  const setSetting = (k, v) => update({ settings: { ...S, [k]: v } });

  const pickFile = async () => {
    if (!state.program.trim()) return Alert.alert("Program code needed", "Enter your program code first (e.g. BED-ICT-3).");
    const res = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, type: "*/*" });
    if (res.canceled) return;
    setBusy("Reading timetable…");
    try {
      const f = res.assets[0];
      const b64 = await FileSystem.readAsStringAsync(f.uri, { encoding: "base64" });
      const out = extractClasses(await parseTimetable(b64, f.name || ""), state.program.trim());
      if (!out.classes.length) throw new Error(out.matchedRows ? "Found your programme but could not work out days/times in this layout." : `No rows found for "${state.program.trim()}". Check the program code.`);
      update({ classes: out.classes });
      Alert.alert("Timetable loaded", `Found ${out.classes.length} class sessions. Review them below and remove any that are wrong.`);
    } catch (e) { Alert.alert("Upload failed", e.message); }
    setBusy("");
  };

  const addRoutine = () => {
    const start = normTime(rt.start), end = normTime(rt.end);
    if (!rt.title.trim() || !start || !end) return Alert.alert("Routine", "Enter a title and times like 07:00 and 07:30.");
    update({ routines: [...state.routines, { id: uid(), title: rt.title.trim(), start, end, days: parseDays(rt.days) }] });
    setRt({ title: "", start: "", end: "", days: "" });
  };

  const generate = async () => {
    if (!normTime(S.wake) || !normTime(S.sleep)) return Alert.alert("Check times", "Use 24h format, e.g. 06:30.");
    setBusy("AI is building your week…");
    try {
      const locked = state.events.filter((e) => e.locked);
      const classEvents = state.classes.map((c) => ({ ...c, id: uid(), type: "class", locked: false })).filter((c) => !locked.some((l) => overlap(l, c)));
      const routineEvents = [];
      state.routines.forEach((r) => r.days.forEach((d) => {
        const ev = { id: uid(), day: d, start: r.start, end: r.end, title: r.title, type: "routine", locked: false };
        if (![...locked, ...classEvents].some((x) => overlap(x, ev))) routineEvents.push(ev);
      }));
      const fixed = [...locked, ...classEvents, ...routineEvents];
      const out = { events: planSchedule({
        wake: S.wake, sleep: S.sleep, goals: state.goals, sessionLength: +S.sessionLength || 50, breakLength: +S.breakLength || 10, fixed,
      }, state.model) };
      const generated = out.events.map((e) => ({ ...e, id: uid(), locked: false }));
      const events = sortEvents([...fixed, ...generated]);
      update({ events });
      await scheduleAll(events, +S.leadMinutes || 0);
      done();
    } catch (e) { Alert.alert("Could not generate", e.message); }
    setBusy("");
  };

  return (
    <ScrollView contentContainerStyle={st.pad} keyboardShouldPersistTaps="handled">
      <Text style={st.h1}>Setup</Text>

      <Text style={st.h2}>1. Timetable</Text>
      <Field label="Program code" value={state.program} onChange={(v) => update({ program: v })} placeholder="BED-ICT-3" />
      <Btn label={state.classes.length ? `Re-upload timetable (${state.classes.length} classes loaded)` : "Upload timetable (.xlsx)"} onPress={pickFile} />
      {state.classes.map((c, i) => (
        <View key={i} style={st.chip}>
          <Text style={{ flex: 1 }}>{DAYS[c.day]} {c.start}–{c.end} · {c.title}</Text>
          <TouchableOpacity onPress={() => update({ classes: state.classes.filter((_, j) => j !== i) })}><Text style={st.x}>✕</Text></TouchableOpacity>
        </View>
      ))}

      <Text style={st.h2}>2. Your day</Text>
      <View style={st.row}>
        <Field style={st.half} label="Wake up" value={S.wake} onChange={(v) => setSetting("wake", v)} placeholder="06:30" />
        <Field style={st.half} label="Sleep" value={S.sleep} onChange={(v) => setSetting("sleep", v)} placeholder="22:30" />
      </View>

      <Text style={st.h2}>3. Fixed routines</Text>
      {state.routines.map((r) => (
        <View key={r.id} style={st.chip}>
          <Text style={{ flex: 1 }}>{r.title} · {r.start}–{r.end} · {r.days.length === 7 ? "daily" : r.days.map((d) => DAYS[d]).join(",")}</Text>
          <TouchableOpacity onPress={() => update({ routines: state.routines.filter((x) => x.id !== r.id) })}><Text style={st.x}>✕</Text></TouchableOpacity>
        </View>
      ))}
      <Field label="Title" value={rt.title} onChange={(v) => setRt({ ...rt, title: v })} placeholder="Gym, Prayer, Commute…" />
      <View style={st.row}>
        <Field style={st.half} label="From" value={rt.start} onChange={(v) => setRt({ ...rt, start: v })} placeholder="17:00" />
        <Field style={st.half} label="To" value={rt.end} onChange={(v) => setRt({ ...rt, end: v })} placeholder="18:00" />
      </View>
      <Field label="Days (blank = every day)" value={rt.days} onChange={(v) => setRt({ ...rt, days: v })} placeholder="Mon Wed Fri" />
      <Btn label="+ Add routine" onPress={addRoutine} light />

      <Text style={st.h2}>4. Study goals</Text>
      <Field multiline label="One per line: subject, hours/week" value={state.goals} onChange={(v) => update({ goals: v })} placeholder={"Databases - 5h\nWeb development - 4h\nExam revision - 3h"} />

      <Text style={st.h2}>5. Preferences</Text>
      <View style={st.row}>
        <Field style={st.third} label="Session (min)" value={String(S.sessionLength)} onChange={(v) => setSetting("sessionLength", v)} keyboardType="numeric" />
        <Field style={st.third} label="Break (min)" value={String(S.breakLength)} onChange={(v) => setSetting("breakLength", v)} keyboardType="numeric" />
        <Field style={st.third} label="Remind (min)" value={String(S.leadMinutes)} onChange={(v) => setSetting("leadMinutes", v)} keyboardType="numeric" />
      </View>

      {busy ? <View style={st.busy}><ActivityIndicator color="#4F46E5" /><Text style={{ marginLeft: 8 }}>{busy}</Text></View>
        : <Btn label="✨ Generate my weekly schedule" onPress={generate} />}
      <Text style={st.note}>Locked blocks (🔒) are kept when you regenerate.</Text>
    </ScrollView>
  );
}

const Field = ({ label, onChange, style, multiline, ...p }) => (
  <View style={[{ marginBottom: 10 }, style]}>
    <Text style={st.label}>{label}</Text>
    <TextInput style={[st.input, multiline && { height: 90, textAlignVertical: "top" }]} multiline={multiline} onChangeText={onChange} placeholderTextColor="#94A3B8" {...p} />
  </View>
);
const Btn = ({ label, onPress, light }) => (
  <TouchableOpacity style={[st.btn, light && st.btnLight]} onPress={onPress}>
    <Text style={[st.btnText, light && { color: "#4F46E5" }]}>{label}</Text>
  </TouchableOpacity>
);

const st = StyleSheet.create({
  pad: { padding: 16, paddingBottom: 40 },
  h1: { fontSize: 26, fontWeight: "800", marginBottom: 4 },
  h2: { fontSize: 17, fontWeight: "700", marginTop: 18, marginBottom: 8 },
  label: { fontSize: 12, color: "#475569", marginBottom: 4 },
  input: { backgroundColor: "#fff", borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 10, padding: 10, fontSize: 15 },
  row: { flexDirection: "row", gap: 10 },
  half: { flex: 1 }, third: { flex: 1 },
  btn: { backgroundColor: "#4F46E5", padding: 14, borderRadius: 12, alignItems: "center", marginTop: 6 },
  btnLight: { backgroundColor: "#EEF2FF" },
  btnText: { color: "#fff", fontWeight: "700", fontSize: 15 },
  chip: { flexDirection: "row", backgroundColor: "#fff", padding: 10, borderRadius: 10, marginBottom: 6, borderWidth: 1, borderColor: "#E2E8F0" },
  x: { color: "#DC2626", fontWeight: "800", paddingHorizontal: 6 },
  busy: { flexDirection: "row", alignItems: "center", justifyContent: "center", padding: 16 },
  note: { textAlign: "center", color: "#64748B", marginTop: 10, fontSize: 12 },
});
