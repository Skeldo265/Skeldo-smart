const clean = (u) => u.replace(/\/+$/, "");

async function parse(r) {
  let j = {};
  try { j = await r.json(); } catch {}
  if (!r.ok) throw new Error(j.error || `Server error ${r.status}`);
  return j;
}

export async function uploadTimetable(base, file, programCode) {
  const fd = new FormData();
  fd.append("programCode", programCode);
  fd.append("file", { uri: file.uri, name: file.name, type: file.mimeType || "application/octet-stream" });
  return parse(await fetch(clean(base) + "/api/parse-timetable", { method: "POST", body: fd }));
}

export async function generateSchedule(base, payload) {
  return parse(await fetch(clean(base) + "/api/generate-schedule", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
  }));
}
