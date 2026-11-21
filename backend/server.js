import "dotenv/config";
import express from "express";
import cors from "cors";
import multer from "multer";
import XLSX from "xlsx";
import { GoogleGenAI, Type } from "@google/genai";

const app = express();
app.use(cors());
app.use(express.json({ limit: "5mb" }));
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } });

const ai = process.env.GEMINI_API_KEY ? new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY }) : null;
const MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";

const norm = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const toMin = (t) => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(t)); return m ? +m[1] * 60 + +m[2] : null; };
const hhmm = (h, m) => String(h).padStart(2, "0") + ":" + String(m).padStart(2, "0");
const DAY_RX = [/^mon/i, /^tue/i, /^wed/i, /^thu/i, /^fri/i, /^sat/i, /^sun/i];
const dayIndex = (s) => DAY_RX.findIndex((r) => r.test(String(s || "").trim()));

// ---------- Excel reading ----------
function sheetRows(ws) {
  const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: "" });
  for (const mg of ws["!merges"] || []) { // forward-fill merged cells
    const v = rows[mg.s.r]?.[mg.s.c];
    for (let r = mg.s.r; r <= mg.e.r; r++)
      for (let c = mg.s.c; c <= mg.e.c; c++) if (rows[r]) rows[r][c] = v;
  }
  return rows;
}

function collectMatches(wb, code) {
  const key = norm(code);
  const lines = [];
  for (const name of wb.SheetNames) {
    const rows = sheetRows(wb.Sheets[name]);
    const header = rows.slice(0, 6).map((r) => r.join(" | ")).filter((l) => l.replace(/[ |]/g, ""));
    let lastDay = "";
    rows.forEach((r, i) => {
      const d = r.find((c) => dayIndex(c) >= 0);
      if (d) lastDay = String(d).trim();
      if (norm(r.join("")).includes(key)) {
        lines.push({ sheet: name, header, day: lastDay, row: i + 1, cells: r.filter((c) => String(c).trim()).map(String) });
      }
    });
  }
  return lines;
}

// Fallback when Gemini is unavailable: find "08:00-10:00" style ranges in matched rows.
function heuristicExtract(matches) {
  const out = [];
  const rx = /(\d{1,2})[:.](\d{2})\s*(?:-|–|to)\s*(\d{1,2})[:.](\d{2})/i;
  for (const m of matches) {
    const text = m.cells.join(" ");
    const t = rx.exec(text);
    const d = dayIndex(m.day);
    if (!t || d < 0) continue;
    const title = m.cells.filter((c) => !rx.test(c) && dayIndex(c) < 0).sort((a, b) => b.length - a.length)[0] || "Class";
    out.push({ day: d, start: hhmm(+t[1], +t[2]), end: hhmm(+t[3], +t[4]), title, location: "" });
  }
  return out;
}

const classSchema = {
  type: Type.ARRAY,
  items: {
    type: Type.OBJECT,
    properties: {
      day: { type: Type.INTEGER, description: "0=Monday ... 6=Sunday" },
      start: { type: Type.STRING, description: "24h HH:MM" },
      end: { type: Type.STRING, description: "24h HH:MM" },
      title: { type: Type.STRING },
      location: { type: Type.STRING },
    },
    required: ["day", "start", "end", "title"],
  },
};

async function aiExtract(matches, code) {
  const payload = matches.slice(0, 400).map((m) => ({
    sheetHeaderRows: m.header, dayContext: m.day, rowCells: m.cells,
  }));
  const res = await ai.models.generateContent({
    model: MODEL,
    contents:
      `You read rows from a university master timetable containing many programs. ` +
      `Extract ONLY the class sessions that belong to program code "${code}" (ignore other programs that merely share a row). ` +
      `Use the header rows to work out the time slots and the dayContext for the weekday. ` +
      `Times must be 24-hour HH:MM. day: 0=Monday..6=Sunday. Do not invent classes.\n\n` +
      JSON.stringify(payload),
    config: { responseMimeType: "application/json", responseSchema: classSchema, temperature: 0 },
  });
  return JSON.parse(res.text);
}

const cleanClasses = (list) =>
  (list || []).filter((c) => c.day >= 0 && c.day <= 6 && toMin(c.start) != null && toMin(c.end) != null && toMin(c.end) > toMin(c.start))
    .map((c) => ({ day: c.day, start: c.start, end: c.end, title: String(c.title || "Class").slice(0, 80), location: c.location || "" }));

app.post("/api/parse-timetable", upload.single("file"), async (req, res) => {
  try {
    const code = (req.body.programCode || "").trim();
    if (!req.file) return res.status(400).json({ error: "No file uploaded." });
    if (!code) return res.status(400).json({ error: "Enter your program code (e.g. BED-ICT-3)." });
    const name = req.file.originalname.toLowerCase();
    if (!/\.(xlsx|xls)$/.test(name))
      return res.status(415).json({ error: "Only Excel (.xlsx) is supported right now. PDF and Word support is coming." });

    const wb = XLSX.read(req.file.buffer, { type: "buffer" });
    const matches = collectMatches(wb, code);
    if (!matches.length) return res.status(404).json({ error: `No rows found for "${code}". Check the program code.` });

    let classes = [];
    let method = "ai";
    if (ai) {
      try { classes = cleanClasses(await aiExtract(matches, code)); } catch (e) { console.error("Gemini extract failed:", e.message); }
    }
    if (!classes.length) { classes = cleanClasses(heuristicExtract(matches)); method = "heuristic"; }
    res.json({ programCode: code, matchedRows: matches.length, method, classes });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Could not read that file: " + e.message });
  }
});

// ---------- Schedule generation ----------
const eventSchema = {
  type: Type.ARRAY,
  items: {
    type: Type.OBJECT,
    properties: {
      day: { type: Type.INTEGER },
      start: { type: Type.STRING },
      end: { type: Type.STRING },
      title: { type: Type.STRING },
      type: { type: Type.STRING, enum: ["study", "break", "meal", "activity"] },
    },
    required: ["day", "start", "end", "title", "type"],
    propertyOrdering: ["day", "start", "end", "title", "type"],
  },
};

const overlaps = (a, b) => a.day === b.day && toMin(a.start) < toMin(b.end) && toMin(b.start) < toMin(a.end);

app.post("/api/generate-schedule", async (req, res) => {
  try {
    if (!ai) return res.status(500).json({ error: "Server has no GEMINI_API_KEY set." });
    const { wake = "06:30", sleep = "22:30", goals = "", sessionLength = 50, breakLength = 10, fixed = [] } = req.body;
    const wk = toMin(wake), sl = toMin(sleep);
    if (wk == null || sl == null || sl <= wk) return res.status(400).json({ error: "Invalid wake/sleep times." });

    const prompt =
      `You are a study planner. Build a balanced WEEKLY schedule (days 0=Monday..6=Sunday).\n` +
      `Awake window: ${wake} to ${sleep}. Never schedule outside it.\n` +
      `FIXED blocks (classes, routines, locked items) are immovable; NEVER overlap them and do not repeat them:\n${JSON.stringify(fixed.map(({ day, start, end, title, type }) => ({ day, start, end, title, type })))}\n` +
      `Study goals (subject / hours per week):\n${goals || "No specific goals: add general revision."}\n` +
      `Rules: study sessions about ${sessionLength} min each, followed by a ${breakLength} min break; ` +
      `add meals (breakfast, lunch, dinner) in free gaps if not already in fixed blocks; ` +
      `spread subjects across days, avoid long study right after waking or just before sleep, keep one lighter evening, ` +
      `leave some free time on weekends. Titles should be short and specific (e.g. "Study: Databases"). ` +
      `Return ONLY the NEW blocks (types study, break, meal, activity).`;

    const out = await ai.models.generateContent({
      model: MODEL,
      contents: prompt,
      config: { responseMimeType: "application/json", responseSchema: eventSchema, temperature: 0.5 },
    });
    let events = JSON.parse(out.text);

    events = events.filter((e) => e.day >= 0 && e.day <= 6 && toMin(e.start) != null && toMin(e.end) != null &&
      toMin(e.start) >= wk && toMin(e.end) <= sl && toMin(e.end) > toMin(e.start));
    const accepted = [];
    for (const e of events) {
      if (![...fixed, ...accepted].some((x) => overlaps(e, x))) accepted.push(e);
    }
    res.json({ events: accepted, dropped: events.length - accepted.length });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Schedule generation failed: " + e.message });
  }
});

app.get("/health", (_, r) => r.json({ ok: true, gemini: !!ai }));
const port = process.env.PORT || 3000;
app.listen(port, "0.0.0.0", () => console.log(`API on :${port} (Gemini ${ai ? "ready" : "NOT configured"})`));
