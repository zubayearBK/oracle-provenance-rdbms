const API_BASE = import.meta.env.VITE_API_BASE_URL || "";

async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
    ...options,
  });

  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { detail: { message: text } };
  }

  if (!res.ok) {
    const detail = data?.detail;
    const oraCode = detail?.ora_code ? `[${detail.ora_code}] ` : "";
    const msg =
      typeof detail === "string"
        ? detail
        : detail?.message || `HTTP ${res.status} error`;
    const err = new Error(`${oraCode}${msg}`);
    err.oraCode = detail?.ora_code || null;
    err.status = res.status;
    throw err;
  }

  return data;
}

export const api = {
  getHealth: () => request("/api/health"),
  getState: () => request("/api/state"),
  createStudent: (payload) =>
    request("/api/students", { method: "POST", body: JSON.stringify(payload) }),
  createWorkshop: (payload) =>
    request("/api/workshops", { method: "POST", body: JSON.stringify(payload) }),
  renameWorkshop: (workshopId, title) =>
    request(`/api/workshops/${workshopId}/title`, {
      method: "PATCH",
      body: JSON.stringify({ title }),
    }),
  cancelWorkshop: (workshopId, reason) =>
    request(`/api/workshops/${workshopId}/cancel`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),
  deleteWorkshop: (workshopId) =>
    request(`/api/workshops/${workshopId}`, { method: "DELETE" }),
  createBooking: (payload) =>
    request("/api/bookings", { method: "POST", body: JSON.stringify(payload) }),
  withdrawBooking: (workshopId, studentId) =>
    request(`/api/bookings/${workshopId}/${studentId}/withdraw`, {
      method: "POST",
    }),
  deleteBooking: (workshopId, studentId) =>
    request(`/api/bookings/${workshopId}/${studentId}`, { method: "DELETE" }),
  getAudit: (params) => {
    const search = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== "" && v !== null && v !== undefined) {
        search.set(k, String(v));
      }
    });
    return request(`/api/audit?${search.toString()}`);
  },
  getProvenanceQueries: () => request("/api/provenance/queries"),
  getWorkshopLineage: (workshopId) =>
    request(`/api/provenance/lineage/workshop/${workshopId}`),
  getBookingLineage: (workshopId, studentId) =>
    request(`/api/provenance/lineage/booking/${workshopId}/${studentId}`),
  runRollbackTest: () => request("/api/demo/rollback-test", { method: "POST" }),
  runTamperTest: () => request("/api/demo/tamper-test", { method: "POST" }),
};
