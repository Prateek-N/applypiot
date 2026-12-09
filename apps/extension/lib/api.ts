import { getStored } from "./storage";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Paths the content script may reach through the background proxy. */
export const CONTENT_ALLOWED_PATHS = new Set([
  "/api/fill/plan",
  "/api/fill/learn",
  "/api/applications",
  "/api/jobs/save",
]);

/**
 * Call the dashboard API with the paired token. Runs in the background service worker only,
 * so the token never enters a web page and CORS doesn't apply (host permission on the API origin).
 */
export async function apiFetch<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const { token, serverUrl } = await getStored();
  if (!token && path !== "/api/extension/pair")
    throw new ApiError(401, "Not paired — open the ApplyPilot popup");
  const res = await fetch(`${serverUrl}${path}`, {
    method: init.method ?? (init.body !== undefined ? "POST" : "GET"),
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(init.body !== undefined ? { "content-type": "application/json" } : {}),
    },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new ApiError(res.status, data.error ?? `HTTP ${res.status}`);
  return data;
}

/** Download a file (resume) and return base64 so it can cross the message boundary. */
export async function fetchFileBase64(url: string): Promise<{ b64: string; type: string }> {
  const { token, serverUrl } = await getStored();
  const target = new URL(url, serverUrl);
  if (target.origin !== new URL(serverUrl).origin)
    throw new ApiError(400, "Refusing to fetch from another origin");
  const res = await fetch(target, { headers: token ? { authorization: `Bearer ${token}` } : {} });
  if (!res.ok) throw new ApiError(res.status, `File download failed (${res.status})`);
  const buf = new Uint8Array(await res.arrayBuffer());
  let bin = "";
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return { b64: btoa(bin), type: res.headers.get("content-type") ?? "application/octet-stream" };
}
