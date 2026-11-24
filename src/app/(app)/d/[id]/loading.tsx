import { Skeleton } from "@/components/ui/skeleton";

export default function DropLoading() {
  return (
    <div className="space-y-5 pt-2" aria-busy>
      <span role="status" className="sr-only">
        Loading…
      </span>
      <Skeleton className="h-80 w-full rounded-[30px]" />
      <Skeleton className="h-48 w-full rounded-[28px]" />
    </div>
  );
}
