import { POST as dripRoute } from "@/app/api/drip/route";
import { GET as lanesRoute } from "@/app/api/lanes/route";
import { POST as depositRoute } from "@/app/api/quote/deposit/route";
import { POST as quoteRoute } from "@/app/api/quote/route";
import { POST as permitRoute } from "@/app/api/relay/permit/route";
import { GET as transferRoute, PATCH as patchTransferRoute } from "@/app/api/transfers/[id]/route";
import { POST as createTransferRoute } from "@/app/api/transfers/route";
import { clientEnv } from "@/config/env";

/**
 * The MCP tools act through Todoku Bridge's own API handlers, called in-process: the same validation, on-chain checks
 * and rate limits as the website, with the chat app's caller address passed on so its limits stay its own.
 */

export type ApiResult<T> = { ok: true; data: T } | { ok: false; status: number; error: string };

const base = () => clientEnv.NEXT_PUBLIC_APP_URL.replace(/\/$/, "");

function request(path: string, ip: string, init?: { method?: string; body?: unknown }): Request {
  return new Request(`${base()}${path}`, {
    method: init?.method ?? "GET",
    headers: { "content-type": "application/json", "x-real-ip": ip },
    body: init?.body === undefined ? undefined : JSON.stringify(init.body),
  });
}

async function read<T>(response: Response): Promise<ApiResult<T>> {
  const body = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!response.ok) return { ok: false, status: response.status, error: body?.error ?? `Bridge answered ${response.status}` };
  return { ok: true, data: body as T };
}

const params = <P,>(value: P) => ({ params: Promise.resolve(value) }) as never;

export const bridgeApi = {
  quote: async <T,>(body: unknown, ip: string) => read<T>(await quoteRoute(request("/api/quote", ip, { method: "POST", body }))),
  deposit: async <T,>(body: unknown, ip: string) => read<T>(await depositRoute(request("/api/quote/deposit", ip, { method: "POST", body }))),
  createTransfer: async <T,>(body: unknown, ip: string) => read<T>(await createTransferRoute(request("/api/transfers", ip, { method: "POST", body }))),
  transfer: async <T,>(id: string, ip: string) => read<T>(await transferRoute(request(`/api/transfers/${id}`, ip), params({ id }))),
  patchTransfer: async <T,>(id: string, body: unknown, ip: string) =>
    read<T>(await patchTransferRoute(request(`/api/transfers/${id}`, ip, { method: "PATCH", body }), params({ id }))),
  drip: async <T,>(body: unknown, ip: string) => read<T>(await dripRoute(request("/api/drip", ip, { method: "POST", body }))),
  permit: async <T,>(body: unknown, ip: string) => read<T>(await permitRoute(request("/api/relay/permit", ip, { method: "POST", body }))),
  lanes: async <T,>(ip: string, fresh = false) => read<T>(await lanesRoute(request(`/api/lanes${fresh ? "?fresh=1" : ""}`, ip))),
};
