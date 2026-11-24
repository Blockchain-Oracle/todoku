import { Skeleton } from "@/components/ui/skeleton";

export default function ReceiptLoading() {
  return (
    <div className="mx-auto max-w-md space-y-5 pt-2" aria-busy>
      <span role="status" className="sr-only">
        Loading…
      </span>
      <Skeleton className="h-[460px] w-full rounded-3xl" />
      <Skeleton className="h-48 w-full rounded-3xl" />
    </div>
  );
}
