export const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const toMin = (t) => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(t).trim()); return m ? +m[1] * 60 + +m[2] : null; };
export const fmt = (min) => String(Math.floor(min / 60)).padStart(2, "0") + ":" + String(min % 60).padStart(2, "0");
export const normTime = (t) => { const m = toMin(t); return m == null || m > 1439 ? null : fmt(m); };
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const overlap = (a, b) => a.day === b.day && toMin(a.start) < toMin(b.end) && toMin(b.start) < toMin(a.end);
export const sortEvents = (list) => [...list].sort((a, b) => a.day - b.day || toMin(a.start) - toMin(b.start));
export const parseDays = (s) => {
  if (!s || !s.trim()) return [0, 1, 2, 3, 4, 5, 6];
  const out = [];
  s.split(/[ ,]+/).forEach((p) => { const i = DAYS.findIndex((d) => d.toLowerCase() === p.slice(0, 3).toLowerCase()); if (i >= 0 && !out.includes(i)) out.push(i); });
  return out.length ? out : [0, 1, 2, 3, 4, 5, 6];
};
export const TYPE_COLORS = { class: "#4F46E5", study: "#059669", break: "#F59E0B", meal: "#EA580C", routine: "#0891B2", activity: "#DB2777", custom: "#6B7280" };
