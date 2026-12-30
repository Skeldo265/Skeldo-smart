// Constraint-based weekly planner (runs fully offline). Fixed blocks are never moved.
// Study slots are chosen by: score = (1-w)*habit rules + w*learned model, with spreading
// across days, workload balancing and breaks after every session.
import { modelScorer, modelWeight } from "./learner.js";

const toMin = (t) => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(t).trim()); return m ? +m[1] * 60 + +m[2] : null; };
const fmt = (x) => String(Math.floor(x / 60)).padStart(2, "0") + ":" + String(x % 60).padStart(2, "0");
const overlap = (a, b) => a[0] < b[1] && b[0] < a[1];
const MEAL_WORDS = { Breakfast: /breakfast/i, Lunch: /lunch/i, Dinner: /dinner|supper/i };

export function parseGoals(text) {
  const goals = [];
  for (let line of String(text || "").split("\n")) {
    line = line.trim();
    if (!line) continue;
    const m = /(\d+(?:\.\d+)?)\s*(hours?|hrs?|h|minutes?|mins?|m)?\s*$/i.exec(line);
    let hours = 3, name = line;
    if (m) {
      const v = +m[1], unit = (m[2] || "h").toLowerCase();
      hours = unit.startsWith("m") ? v / 60 : v;
      name = line.slice(0, m.index).replace(/^[\s\-:–,@]+|[\s\-:–,@]+$/g, "") || line;
    }
    goals.push([name.slice(0, 40), Math.min(hours, 40)]);
  }
  return goals;
}

function prior(day, s, e, wake, sleep, classEnds) {
  const h = s / 60;
  let p = 0.5;
  if (h >= 9 && h < 12) p += 0.2; else if (h >= 14 && h < 17) p += 0.15; else if (h >= 19 && h < 21) p += 0.1;
  if (h >= 12 && h < 14) p -= 0.15;
  if (h >= 21) p -= 0.2;
  if (s - wake < 60) p -= 0.3;
  if (sleep - e < 75) p -= 0.3;
  if (day >= 5) p -= 0.1;
  if (classEnds.some((ce) => s - ce >= 0 && s - ce <= 45)) p += 0.05;
  return p;
}

// req: {wake, sleep, goals, sessionLength, breakLength, fixed:[{day,start,end,title,type}]}
export function planSchedule(req, model = null) {
  const wake = toMin(req.wake ?? "06:30"), sleep = toMin(req.sleep ?? "22:30");
  if (wake == null || sleep == null || sleep <= wake) throw new Error("Invalid wake/sleep times.");
  const L = Math.max(20, Math.min(+req.sessionLength || 50, 180));
  const B = Math.max(0, Math.min(+req.breakLength || 10, 60));
  const busy = [[], [], [], [], [], [], []], classEnds = [[], [], [], [], [], [], []], titles = ["", "", "", "", "", "", ""];
  for (const f of req.fixed || []) {
    const s = toMin(f.start), e = toMin(f.end);
    if (s == null || e == null || e <= s || !(f.day >= 0 && f.day <= 6)) continue;
    busy[f.day].push([s, e]);
    titles[f.day] += " " + (f.title || "");
    if (f.type === "class") classEnds[f.day].push(e);
  }
  const free = (d, s, e) => s >= wake && e <= sleep && busy[d].every((b) => !overlap([s, e], b));
  const out = [];
  const add = (d, s, e, title, type) => { busy[d].push([s, e]); out.push({ day: d, start: fmt(s), end: fmt(e), title, type }); };

  const meals = [["Breakfast", wake + 15, wake + 120, wake + 30, 30], ["Lunch", 720, 840, 750, 45], ["Dinner", 1080, 1200, 1110, 45]];
  for (let d = 0; d < 7; d++) for (const [name, ws, we, ideal, dur] of meals) {
    if (MEAL_WORDS[name].test(titles[d])) continue;
    const starts = []; for (let s = ws; s <= we - dur; s += 15) starts.push(s);
    starts.sort((a, b) => Math.abs(a - ideal) - Math.abs(b - ideal));
    const s = starts.find((x) => free(d, x, x + dur));
    if (s != null) add(d, s, s + dur, name, "meal");
  }

  let goals = parseGoals(req.goals);
  if (!goals.length) goals = [["General revision", 4]];
  const counts = Object.fromEntries(goals.map(([n, h]) => [n, Math.max(1, Math.round((h * 60) / L))]));
  const need = [];
  while (Object.values(counts).some((v) => v > 0) && need.length < 80)
    for (const n of Object.keys(counts).sort((a, b) => counts[b] - counts[a])) if (counts[n] > 0) { need.push(n); counts[n]--; }

  const scorer = modelScorer(model), w = model ? modelWeight(model) : 0;
  const score = (d, s, e) => {
    const pr = prior(d, s, e, wake, sleep, classEnds[d]);
    return scorer ? w * scorer(d, s, e, wake, sleep) + (1 - w) * pr : pr;
  };
  const load = [0, 0, 0, 0, 0, 0, 0], perSubj = {};
  for (const n of need) {
    let best = null;
    for (let d = 0; d < 7; d++) for (let s = wake; s <= sleep - L; s += 15) {
      const e = s + L;
      if (!free(d, s, e)) continue;
      const sc = score(d, s, e) - 0.25 * (perSubj[n + d] || 0) - (0.15 * load[d]) / 60;
      if (!best || sc > best[0] + 1e-9) best = [sc, d, s, e];
    }
    if (!best) continue;
    const [, d, s, e] = best;
    add(d, s, e, "Study: " + n, "study");
    load[d] += L; perSubj[n + d] = (perSubj[n + d] || 0) + 1;
    let be = e + B;
    while (be > e && !free(d, e, be)) be -= 5;
    if (be - e >= 5) add(d, e, be, "Break", "break");
  }
  return out.sort((a, b) => a.day - b.day || a.start.localeCompare(b.start));
}
