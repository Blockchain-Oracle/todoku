import type { RowStatus } from "./row";

/** A transfer's status as the explorer names it, with its dot. One list for the filter and the rows. */
export const STATUS: Record<RowStatus, { label: string; dot: string }> = {
  pending: { label: "In progress", dot: "bg-live" },
  done: { label: "Delivered", dot: "bg-success-ink" },
  refunded: { label: "Refunded", dot: "bg-refund" },
  waiting: { label: "Waiting on the sender", dot: "bg-[#d99a1e]" },
};
