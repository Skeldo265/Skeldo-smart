// Finds the classes of one programme inside a multi-programme master timetable.
const TIME_RX = /(\d{1,2})[:.](\d{2})\s*(?:-|–|—|to)\s*(\d{1,2})[:.](\d{2})/i;
const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const norm = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const dayIndex = (s) => {
  s = String(s || "").trim().toLowerCase();
  return !s || s.length > 14 ? -1 : DAYS.findIndex((d) => s.startsWith(d));
};
const fmt = (m) => String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");

export function parseTimeRange(text) {
  const m = TIME_RX.exec(String(text || ""));
  if (!m) return null;
  let [, h1, m1, h2, m2] = m.map(Number);
  let s = h1 * 60 + m1, e = h2 * 60 + m2;
  if (s < 360 && s + 720 <= 1440) { s += 720; e += 720; }
  else if (e <= s && e + 720 <= 1440) e += 720;
  return s >= 0 && s < e && e <= 1440 ? [s, e] : null;
}

// Row matches the programme if its text contains the code, or (fallback) all parts of it,
// so "BED-ICT-3" finds "BEDICT35", "BED ICT 3" etc.
function makeMatcher(code) {
  const key = norm(code);
  const parts = String(code).split(/[^A-Za-z0-9]+/).filter(Boolean).map((p) => p.toUpperCase());
  return {
    strict: (text) => key && norm(text).includes(key),
    loose: (text) => { const n = norm(text); return parts.length > 1 && parts.every((p) => n.includes(p)); },
  };
}

function collect(sheets, test) {
  const out = [];
  for (const sh of sheets) {
    const header = sh.rows.slice(0, 6);
    let lastDay = "";
    sh.rows.forEach((r, i) => {
      const d = r.find((c) => dayIndex(c) >= 0);
      if (d) lastDay = String(d).trim();
      if (r.some((c) => String(c).trim() && test(c))) out.push({ header, day: lastDay, raw: r.map(String), row: i + 1 });
    });
  }
  return out;
}

function cleanTitle(cell, code) {
  const pat = String(code).replace(/[^A-Za-z0-9]/g, "").split("").map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("[-\\s_/.]*");
  let t = pat ? cell.replace(new RegExp(pat + "[A-Za-z0-9]*", "i"), "") : cell; // also drops attached suffix, e.g. BEDICT3|5
  return t.replace(/\s*\n\s*/g, " · ").replace(/\s+/g, " ").replace(/^[\s\-–—:,;·/()]+|[\s\-–—:,;·/()]+$/g, "");
}

export function extractClasses(sheets, code) {
  const mt = makeMatcher(code);
  let test = mt.strict, matches = collect(sheets, test);
  if (!matches.length) { test = mt.loose; matches = collect(sheets, test); }
  const out = [], seen = new Set();
  let skipped = 0;
  for (const m of matches) {
    const raw = m.raw, slots = {}, dayCols = {};
    for (const hr of m.header) hr.forEach((cell, c) => {
      const tr = parseTimeRange(cell);
      if (tr && !(c in slots)) slots[c] = tr;
      const d = dayIndex(cell);
      if (d >= 0 && !(c in dayCols)) dayCols[c] = d;
    });
    const rowTime = raw.map(parseTimeRange).find(Boolean) || null;
    const rowDay = dayIndex(m.day);
    for (let c = 0; c < raw.length; ) {
      const cell = raw[c];
      if (!cell.trim() || !test(cell)) { c++; continue; }
      let c2 = c;
      while (c2 + 1 < raw.length && raw[c2 + 1] === cell) c2++;
      const tr = c in slots && c2 in slots ? [slots[c][0], slots[c2][1]] : parseTimeRange(cell) || rowTime;
      const day = c in dayCols ? dayCols[c] : rowDay;
      if (!tr || day < 0) skipped++;
      else {
        let title = cleanTitle(cell, code);
        if (!title) for (const j of [...Array(c).keys()].reverse().concat(Array.from({ length: raw.length - c2 - 1 }, (_, k) => c2 + 1 + k))) {
          const nb = raw[j].trim();
          if (nb && !parseTimeRange(nb) && dayIndex(nb) < 0 && !test(nb)) { title = nb; break; }
        }
        title = (title || "Class").slice(0, 80);
        const k = [day, tr[0], tr[1], title].join("|");
        if (!seen.has(k)) {
          seen.add(k);
          out.push({ day, start: fmt(tr[0]), end: fmt(tr[1]), title, location: /\b(?:room|rm|lab|hall|venue|theatre|lt)\b[\s.:]*[A-Za-z0-9-]+/i.exec(cell)?.[0] || "" });
        }
      }
      c = c2 + 1;
    }
  }
  out.sort((a, b) => a.day - b.day || a.start.localeCompare(b.start));
  return { classes: out, skipped, matchedRows: matches.length };
}
