"use client";

import { useQuery } from "@tanstack/react-query";

import { isTestnet } from "@/lib/network";
import { demoLineQuery } from "@/lib/query-keys";

/**
 * Test mode: this deployment's bills run on VTpass's sandbox until live access opens (Abu, 29 Nov). The server
 * decides (`VTPASS_ENV`); `/api/demo-line` carries the flag, so no public env var can drift from it. VTpass's test
 * numbers and accounts are valid here, and the app says so wherever delivery is claimed.
 */
export function useTestMode(): boolean {
  const demo = useQuery(demoLineQuery());
  return isTestnet || Boolean(demo.data?.sandbox);
}
