import React, { useState } from "react";
import { View, Text, ScrollView, TouchableOpacity, Modal, TextInput, Switch, StyleSheet, Alert } from "react-native";
import { trainModel } from "./engine/learner.js";
import { DAYS, TYPE_COLORS, normTime, toMin, uid, sortEvents } from "./time";

const TYPES = ["class", "study", "break", "meal", "routine", "custom"];

export default function ScheduleScreen({ state, update }) {
  const todayIdx = (new Date().getDay() + 6) % 7;
  const [day, setDay] = useState(todayIdx);
  const [week, setWeek] = useState(false);
  const [edit, setEdit] = useState(null); // event being edited / created

  const learn = (t) => t === "study" || t === "custom";
  const teach = (list) => { // learn on-device from what the user keeps / removes
    const wake = toMin(state.settings.wake), sleep = toMin(state.settings.sleep);
    const add = list.filter(([e]) => learn(e.type)).map(([e, label]) => ({ day: e.day, start: toMin(e.start), end: toMin(e.end), wake, sleep, label }));
    if (!add.length) return {};
    const samples = [...(state.samples || []), ...add].slice(-500);
    return { samples, model: trainModel(samples) || state.model || null };
  };
  const events = sortEvents(state.events);
  const save = () => {
    const start = normTime(edit.start), end = normTime(edit.end);
    if (!edit.title.trim() || !start || !end || toMin(end) <= toMin(start)) return Alert.alert("Check the block", "Use a title and times like 14:00 → 15:30 (end after start).");
    const ev = { ...edit, title: edit.title.trim(), start, end };
    const old = state.events.find((e) => e.id === ev.id);
    const exists = !!old;
    const tp = teach(old && (old.day !== ev.day || old.start !== ev.start || old.end !== ev.end) ? [[old, 0], [ev, 1]] : [[ev, 1]]);
    update({ events: exists ? state.events.map((e) => (e.id === ev.id ? ev : e)) : [...state.events, ev], ...tp }, true);
    setEdit(null);
  };
  const remove = () => { update({ events: state.events.filter((e) => e.id !== edit.id), ...teach([[edit, 0]]) }, true); setEdit(null); };
  const toggleLock = (e) => update({ events: state.events.map((x) => (x.id === e.id ? { ...x, locked: !x.locked } : x)), ...(e.locked ? {} : teach([[e, 1]])) });
  const addNew = () => setEdit({ id: uid(), day, start: "09:00", end: "10:00", title: "", type: "custom", locked: true });

  const Row = ({ e }) => (
    <TouchableOpacity style={[st.card, { borderLeftColor: TYPE_COLORS[e.type] || "#6B7280" }]} onPress={() => setEdit({ ...e })}>
      <View style={{ flex: 1 }}>
        <Text style={st.time}>{e.start} – {e.end}</Text>
        <Text style={st.title}>{e.title}</Text>
        <Text style={st.type}>{e.type}</Text>
      </View>
      <TouchableOpacity onPress={() => toggleLock(e)} hitSlop={10}><Text style={{ fontSize: 20, opacity: e.locked ? 1 : 0.3 }}>{e.locked ? "🔒" : "🔓"}</Text></TouchableOpacity>
    </TouchableOpacity>
  );

  return (
    <View style={{ flex: 1 }}>
      <View style={st.head}>
        <Text style={st.h1}>{week ? "This week" : DAYS[day] + (day === todayIdx ? " · Today" : "")}</Text>
        <TouchableOpacity onPress={() => setWeek(!week)}><Text style={st.link}>{week ? "Day view" : "Week view"}</Text></TouchableOpacity>
      </View>
      {!week && (
        <View style={st.days}>
          {DAYS.map((d, i) => (
            <TouchableOpacity key={d} onPress={() => setDay(i)} style={[st.dayChip, day === i && st.dayOn]}>
              <Text style={[st.dayText, day === i && { color: "#fff" }]}>{d}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 90 }}>
        {events.length === 0 && <Text style={st.empty}>No schedule yet. Go to Setup and generate one, or tap + to add blocks manually.</Text>}
        {(week ? DAYS.map((_, i) => i) : [day]).map((d) => {
          const list = events.filter((e) => e.day === d);
          return (
            <View key={d}>
              {week && <Text style={st.dayHead}>{DAYS[d]}</Text>}
              {list.map((e) => <Row key={e.id} e={e} />)}
              {!week && list.length === 0 && events.length > 0 && <Text style={st.empty}>Nothing planned. Enjoy the free day!</Text>}
            </View>
          );
        })}
      </ScrollView>
      <TouchableOpacity style={st.fab} onPress={addNew}><Text style={st.fabText}>+</Text></TouchableOpacity>

      <Modal visible={!!edit} animationType="slide" transparent onRequestClose={() => setEdit(null)}>
        {edit && (
          <View style={st.backdrop}>
            <ScrollView style={st.sheet} keyboardShouldPersistTaps="handled">
              <Text style={st.h1}>{state.events.some((e) => e.id === edit.id) ? "Edit block" : "New block"}</Text>
              <Text style={st.label}>Title</Text>
              <TextInput style={st.input} value={edit.title} onChangeText={(v) => setEdit({ ...edit, title: v })} />
              <View style={{ flexDirection: "row", gap: 10 }}>
                <View style={{ flex: 1 }}><Text style={st.label}>Start</Text><TextInput style={st.input} value={edit.start} onChangeText={(v) => setEdit({ ...edit, start: v })} /></View>
                <View style={{ flex: 1 }}><Text style={st.label}>End</Text><TextInput style={st.input} value={edit.end} onChangeText={(v) => setEdit({ ...edit, end: v })} /></View>
              </View>
              <Text style={st.label}>Day</Text>
              <View style={st.wrap}>{DAYS.map((d, i) => (
                <TouchableOpacity key={d} onPress={() => setEdit({ ...edit, day: i })} style={[st.dayChip, edit.day === i && st.dayOn]}><Text style={[st.dayText, edit.day === i && { color: "#fff" }]}>{d}</Text></TouchableOpacity>))}
              </View>
              <Text style={st.label}>Type</Text>
              <View style={st.wrap}>{TYPES.map((t) => (
                <TouchableOpacity key={t} onPress={() => setEdit({ ...edit, type: t })} style={[st.dayChip, edit.type === t && { backgroundColor: TYPE_COLORS[t] }]}><Text style={[st.dayText, edit.type === t && { color: "#fff" }]}>{t}</Text></TouchableOpacity>))}
              </View>
              <View style={st.lockRow}><Text style={{ flex: 1 }}>🔒 Lock (keep when AI regenerates)</Text><Switch value={!!edit.locked} onValueChange={(v) => setEdit({ ...edit, locked: v })} /></View>
              <TouchableOpacity style={st.save} onPress={save}><Text style={st.saveText}>Save</Text></TouchableOpacity>
              {state.events.some((e) => e.id === edit.id) && <TouchableOpacity style={st.del} onPress={remove}><Text style={{ color: "#DC2626", fontWeight: "700" }}>Delete block</Text></TouchableOpacity>}
              <TouchableOpacity style={st.del} onPress={() => setEdit(null)}><Text style={{ color: "#64748B" }}>Cancel</Text></TouchableOpacity>
            </ScrollView>
          </View>
        )}
      </Modal>
    </View>
  );
}

const st = StyleSheet.create({
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: 16, paddingBottom: 6 },
  h1: { fontSize: 24, fontWeight: "800" },
  link: { color: "#4F46E5", fontWeight: "700" },
  days: { flexDirection: "row", paddingHorizontal: 12, gap: 6 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 8 },
  dayChip: { paddingVertical: 8, paddingHorizontal: 11, borderRadius: 20, backgroundColor: "#E2E8F0" },
  dayOn: { backgroundColor: "#4F46E5" },
  dayText: { fontWeight: "600", color: "#334155" },
  dayHead: { fontSize: 16, fontWeight: "800", marginTop: 14, marginBottom: 6, color: "#4F46E5" },
  card: { flexDirection: "row", alignItems: "center", backgroundColor: "#fff", padding: 12, borderRadius: 12, marginBottom: 8, borderLeftWidth: 5, shadowColor: "#000", shadowOpacity: 0.05, shadowRadius: 4, elevation: 1 },
  time: { fontSize: 12, color: "#64748B" },
  title: { fontSize: 16, fontWeight: "700" },
  type: { fontSize: 11, color: "#94A3B8", textTransform: "uppercase" },
  empty: { textAlign: "center", color: "#64748B", marginTop: 30 },
  fab: { position: "absolute", right: 20, bottom: 20, width: 56, height: 56, borderRadius: 28, backgroundColor: "#4F46E5", alignItems: "center", justifyContent: "center", elevation: 4 },
  fabText: { color: "#fff", fontSize: 30, marginTop: -2 },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "flex-end" },
  sheet: { backgroundColor: "#fff", borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 18, maxHeight: "88%" },
  label: { fontSize: 12, color: "#475569", marginTop: 10, marginBottom: 4 },
  input: { borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 10, padding: 10, fontSize: 15 },
  lockRow: { flexDirection: "row", alignItems: "center", marginTop: 12 },
  save: { backgroundColor: "#4F46E5", padding: 14, borderRadius: 12, alignItems: "center", marginTop: 14 },
  saveText: { color: "#fff", fontWeight: "700" },
  del: { alignItems: "center", padding: 12 },
});
