export type {
  Group,
  Server as LocalServer,
  State as Dashboard,
  StopResult,
} from "@devin/contracts";

import type { Server as LocalServer } from "@devin/contracts";

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    cache: "no-store",
    headers: init?.body ? { "Content-Type": "application/json" } : undefined,
  });
  if (!response.ok) {
    const failure = await response.json().catch(() => null);
    throw new Error(failure?.error || `요청을 완료하지 못했어 (${response.status})`);
  }
  return response.json();
}

export function webAddress(server: LocalServer | undefined) {
  if (!server?.web || !server.url || server.status !== "running") return null;
  try {
    const url = new URL(server.url);
    return ["http:", "https:"].includes(url.protocol)
      ? `/api/open/${encodeURIComponent(server.id)}`
      : null;
  } catch {
    return null;
  }
}

export function chatAddress(id: string | null) {
  return id && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)
    ? `codex://threads/${id}`
    : null;
}

export const shortAddress = (server: LocalServer) =>
  server.url?.replace(/^https?:\/\//i, "").replace(/\/$/, "") || `localhost:${server.port}`;

export const serverName = (server: LocalServer) => server.project || server.name || "로컬 서버";
