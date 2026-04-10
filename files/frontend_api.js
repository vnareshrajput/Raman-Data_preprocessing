// src/api.js
// SpectraLab API Service
// All backend communication is centralised here.
// Swap BASE_URL to your Render deployment URL in production.

const BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

/**
 * Generic POST helper.
 * Returns the parsed JSON response or throws an Error with the backend message.
 */
async function post(endpoint, body) {
  const res = await fetch(`${BASE_URL}${endpoint}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || "Server error");
  return data;
}

/**
 * Upload a file (multipart/form-data).
 * Returns { session_id, filename, shape, columns, preview }.
 */
export async function uploadFile(file) {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch(`${BASE_URL}/api/upload`, { method: "POST", body: form });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || "Upload failed");
  return data;
}

/**
 * Step 3 — Select X/Y columns.
 */
export async function selectColumns(sessionId, xCol) {
  return post("/api/select-columns", { session_id: sessionId, x_col: xCol });
}

/**
 * Step 4 — ROI filter.
 */
export async function applyROI(sessionId, roiMin, roiMax) {
  return post("/api/roi", { session_id: sessionId, roi_min: roiMin, roi_max: roiMax });
}

/**
 * Step 5 — Savitzky-Golay smoothing.
 */
export async function applySmoothing(sessionId, windowLength, polyOrder) {
  return post("/api/smooth", {
    session_id: sessionId,
    window_length: windowLength,
    poly_order: polyOrder,
  });
}

/**
 * Step 6 — AsLS baseline correction.
 */
export async function applyBaseline(sessionId, lam, p, niter) {
  return post("/api/baseline", { session_id: sessionId, lam, p, niter });
}

/**
 * Step 7 — Normalization.
 */
export async function applyNormalization(sessionId, method) {
  return post("/api/normalize", { session_id: sessionId, method });
}

/**
 * Step 8 — Mean spectrum calculation.
 */
export async function applyMeanSpectrum(sessionId) {
  return post("/api/mean-spectrum", { session_id: sessionId });
}

/**
 * Step 9 — Download processed CSV.
 * Triggers browser download directly.
 */
export function downloadCSV(sessionId, stage = "normalized") {
  window.open(`${BASE_URL}/api/download/${sessionId}?stage=${stage}`, "_blank");
}
