import test from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import JSZip from "jszip";
import { parseTimetable } from "../src/engine/importers.js";
import { extractClasses } from "../src/engine/extractor.js";
import { planSchedule } from "../src/engine/scheduler.js";
import { trainModel } from "../src/engine/learner.js";

// Master timetable: days down the side (merged), time slots across, several programmes.
const grid = [
  ["MASTER TIMETABLE 2026", "", "", "", ""],
  ["Day", "08:00-09:00", "09:00-10:00", "10:00-11:00", "11:00-12:00"],
  ["Monday", "BEDICT35 Databases Rm 12", "BEDICT35 Databases Rm 12", "BSCICT25 Maths", "BED-SCI-3 Physics"],
  ["Tuesday", "BSCICT25 Networks", "BEDICT35 Web Dev Lab 2", "BEDICT35 Web Dev Lab 2", ""],
  ["Wednesday", "", "BED-SCI-3 Chemistry", "BEDICT35 Pedagogy Hall A", ""],
];
function workbook(bookType) {
  const ws = XLSX.utils.aoa_to_sheet(grid);
  ws["!merges"] = [{ s: { r: 2, c: 1 }, e: { r: 2, c: 2 } }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Sheet1");
  return XLSX.write(wb, { type: "base64", bookType });
}

for (const [ext, type] of [["xlsx", "xlsx"], ["xls", "biff8"]]) {
  test(`imports .${ext} and keeps only the selected programme`, async () => {
    const sheets = await parseTimetable(workbook(type), "t." + ext);
    const { classes } = extractClasses(sheets, "BED-ICT-3");
    assert.equal(classes.length, 3);
    assert.deepEqual(classes[0], { day: 0, start: "08:00", end: "10:00", title: "Databases Rm 12", location: "Rm 12" });
    assert.ok(classes.some((c) => c.day === 1 && c.start === "09:00" && c.end === "11:00"));
    assert.ok(!classes.some((c) => /Maths|Physics|Chemistry|Networks/.test(c.title)));
  });
}

test("imports .docx tables", async () => {
  const cell = (t) => `<w:tc><w:p><w:r><w:t>${t}</w:t></w:r></w:p></w:tc>`;
  const row = (cs) => `<w:tr>${cs.map(cell).join("")}</w:tr>`;
  const xml = `<w:document><w:body><w:tbl>${grid.slice(1).map(row).join("")}</w:tbl></w:body></w:document>`;
  const zip = new JSZip(); zip.file("word/document.xml", xml);
  const sheets = await parseTimetable(await zip.generateAsync({ type: "base64" }), "t.docx");
  assert.equal(extractClasses(sheets, "BEDICT35").classes.length, 3);
});

test("pdf/doc report clearly that they are not supported yet", async () => {
  await assert.rejects(parseTimetable("", "t.pdf"), /not available/);
});

const overlapsAny = (ev) => ev.some((a, i) => ev.slice(i + 1).some((b) => a.day === b.day && a.start < b.end && b.start < a.end));
const fixed = [0, 1, 2, 3, 4].map((d) => ({ day: d, start: "08:00", end: "13:00", title: "Class", type: "class" }))
  .concat([0, 1, 2, 3, 4, 5, 6].map((d) => ({ day: d, start: "16:30", end: "17:30", title: "Exercise", type: "routine" })));
const req = { wake: "05:30", sleep: "22:00", goals: "Databases - 10h\nWeb dev - 8h\nPedagogy - 7h", fixed };

test("schedule: no overlaps, inside waking hours, ~25h of study", () => {
  const ev = planSchedule(req);
  assert.equal(overlapsAny([...ev, ...fixed]), false);
  assert.ok(ev.every((e) => e.start >= "05:30" && e.end <= "22:00"));
  const mins = ev.filter((e) => e.type === "study").reduce((s, e) => s + (+e.end.slice(0, 2) * 60 + +e.end.slice(3) - +e.start.slice(0, 2) * 60 - +e.start.slice(3)), 0);
  assert.ok(mins >= 24 * 60 && mins <= 26 * 60, "study minutes " + mins);
  assert.ok(ev.some((e) => e.type === "break"));
});

test("schedule: locked blocks are respected as fixed", () => {
  const locked = { day: 2, start: "15:00", end: "16:00", title: "Group work", type: "custom" };
  const ev = planSchedule({ ...req, fixed: [...fixed, locked] });
  assert.equal(overlapsAny([...ev, ...fixed, locked]), false);
});

test("learner: schedule shifts toward the times the user keeps", () => {
  const samples = [];
  for (let i = 0; i < 80; i++) { const s = [480, 600, 900, 1140, 1200][i % 5]; samples.push({ day: i % 7, start: s, end: s + 50, wake: 330, sleep: 1320, label: s >= 1140 ? 1 : 0 }); }
  const model = trainModel(samples);
  assert.ok(model);
  const hrs = (ev) => ev.filter((e) => e.type === "study").map((e) => +e.start.slice(0, 2));
  const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  const free = { ...req, fixed: [] };
  assert.ok(avg(hrs(planSchedule(free, model))) > avg(hrs(planSchedule(free))) + 3);
});
