import { Skeleton } from "@/components/ui/skeleton";

export default function BatchLoading() {
  return (
    <div className="space-y-4 pt-2" aria-busy>
      <span role="status" className="sr-only">
        Loading…
      </span>
      <Skeleton className="size-10 rounded-full" />
      <Skeleton className="h-44 w-full rounded-[28px]" />
      <Skeleton className="h-64 w-full rounded-3xl" />
    </div>
  );
}
