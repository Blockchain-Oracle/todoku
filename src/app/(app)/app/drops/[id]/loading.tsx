import { Skeleton } from "@/components/ui/skeleton";

export default function DropDashboardLoading() {
  return (
    <div className="space-y-4 pt-2" aria-busy>
      <span role="status" className="sr-only">
        Loading…
      </span>
      <Skeleton className="h-72 w-full rounded-[30px]" />
      <Skeleton className="h-40 w-full rounded-[26px]" />
    </div>
  );
}
