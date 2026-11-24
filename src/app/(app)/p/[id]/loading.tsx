import { Skeleton } from "@/components/ui/skeleton";

export default function PayLinkLoading() {
  return (
    <div className="space-y-5 pt-2" aria-busy>
      <span role="status" className="sr-only">
        Loading…
      </span>
      <Skeleton className="h-72 w-full rounded-[30px]" />
      <Skeleton className="h-14 w-full rounded-full" />
    </div>
  );
}
