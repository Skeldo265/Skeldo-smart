// Offline timetable readers: .xlsx/.xls (SheetJS) and .docx (zip + XML tables).
import * as XLSX from "xlsx";
import JSZip from "jszip";

function fillMerges(ws, rows) {
  for (const mg of ws["!merges"] || []) {
    const v = rows[mg.s.r]?.[mg.s.c];
    for (let r = mg.s.r; r <= mg.e.r; r++)
      for (let c = mg.s.c; c <= mg.e.c; c++) if (rows[r]) rows[r][c] = v;
  }
}

function readWorkbook(b64) {
  const wb = XLSX.read(b64, { type: "base64" });
  return wb.SheetNames.map((name) => {
    const ws = wb.Sheets[name];
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: "" }).map((r) => r.map(String));
    fillMerges(ws, rows);
    return { name, rows };
  });
}

const decode = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
const cellText = (xml) =>
  xml.split(/<\/w:p>/).map((p) => decode([...p.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map((m) => m[1]).join(""))).filter(Boolean).join("\n");

async function readDocx(b64) {
  const zip = await JSZip.loadAsync(b64, { base64: true });
  const file = zip.file("word/document.xml");
  if (!file) throw new Error("Not a valid .docx file.");
  const xml = await file.async("string");
  const sheets = [];
  [...xml.matchAll(/<w:tbl>([\s\S]*?)<\/w:tbl>/g)].forEach((t, i) => {
    const rows = [...t[1].matchAll(/<w:tr[ >][\s\S]*?<\/w:tr>/g)].map((tr) => {
      const row = [];
      for (const tc of tr[0].matchAll(/<w:tc>([\s\S]*?)<\/w:tc>/g)) {
        const span = +(/<w:gridSpan w:val="(\d+)"/.exec(tc[1])?.[1] || 1);
        const text = cellText(tc[1]);
        for (let k = 0; k < span; k++) row.push(text);
      }
      return row;
    });
    if (rows.length) sheets.push({ name: "Table " + (i + 1), rows });
  });
  if (!sheets.length) throw new Error("No tables found in this Word document.");
  return sheets;
}

// Returns [{name, rows}] (2-D string arrays, merged cells filled).
export async function parseTimetable(b64, fileName) {
  const ext = (fileName.split(".").pop() || "").toLowerCase();
  if (ext === "xlsx" || ext === "xls") return readWorkbook(b64);
  if (ext === "docx") return readDocx(b64);
  if (ext === "pdf" || ext === "doc")
    throw new Error(`.${ext} import is not available in this version yet. Please export the timetable as .xlsx or .docx.`);
  throw new Error("Unsupported file type: ." + ext);
}
