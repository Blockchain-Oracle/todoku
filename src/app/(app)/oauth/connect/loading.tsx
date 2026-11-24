import { Skeleton } from "@/components/ui/skeleton";

export default function ConnectLoading() {
  return (
    <div className="mx-auto w-full max-w-md space-y-4 px-4 py-10" aria-busy>
      <span role="status" className="sr-only">
        Loading…
      </span>
      <Skeleton className="h-[28rem] w-full rounded-3xl" />
    </div>
  );
}
