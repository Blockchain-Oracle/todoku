"use client";

import { useState } from "react";

import { useConnectSheet } from "../connect-sheet";
import type { ReviewRequest } from "./review-sheet";
import { useConnection } from "@/hooks/use-connection";

/**
 * Opening the review sheet: straight away when a wallet is connected, otherwise after the connect sheet, so a
 * choice made before connecting isn't lost.
 */
export function useReview() {
  const { status } = useConnection();
  const { open: openConnect } = useConnectSheet();
  const [review, setReview] = useState<ReviewRequest | null>(null);
  const [pending, setPending] = useState<ReviewRequest | null>(null);

  return {
    request: review ?? (status === "connected" ? pending : null),
    open(request: ReviewRequest) {
      if (status !== "connected") {
        setPending(request);
        openConnect();
        return;
      }
      setReview(request);
    },
    close() {
      setReview(null);
      setPending(null);
    },
  };
}
