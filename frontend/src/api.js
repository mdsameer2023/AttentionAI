export const BASE = import.meta.env.VITE_API_URL || "";
export async function api(path, method = "GET", body) {
  const r = await fetch(`${BASE}/api${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!r.ok) {
    const data = await r.json().catch(() => ({}));
    throw new Error(data.error || `Request failed (${r.status})`);
  }
  return r.status === 204 ? null : r.json();
}
export function duration(value = 0) {
  const s = Math.floor(value);
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60]
    .map((x) => String(x).padStart(2, "0"))
    .join(":");
}
export const score = (v) => (v == null ? "—" : Math.round(v));
export function download(name, data, type = "text/plain") {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export const colors = {
  Focused: "#22c55e",
  Distracted: "#f59e0b",
  Drowsy: "#ef4444",
  Unknown: "#64748b",
};

export async function downloadCsv(path, name) {
  const response=await fetch(`${BASE}/api${path}`);
  if (!response.ok) {
    const body=await response.json().catch(()=>({}));
    throw new Error(body.error || `Download failed (${response.status})`);
  }
  download(name,await response.text(),"text/csv;charset=utf-8");
}
