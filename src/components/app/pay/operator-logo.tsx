/* eslint-disable @next/next/no-img-element -- small local logos, already sized */
import { assetUrl } from "@/lib/asset";
import { cn } from "@/lib/utils";

/** An operator's or biller's logo (VTpass catalogue images in /public/logos), or a monogram when there is none. */
export function OperatorLogo({
  name,
  logo,
  className = "size-10",
}: {
  name: string;
  logo: string | null;
  className?: string;
}) {
  if (logo) {
    return <img width={40} height={40} decoding="async" src={assetUrl(`/logos/${logo}`)} alt="" className={cn("shrink-0 rounded-full bg-white object-cover", className)} />;
  }
  return (
    <span
      aria-hidden
      className={cn("grid shrink-0 place-items-center rounded-full bg-sand font-semibold text-foreground", className)}
    >
      {name.slice(0, 2).toUpperCase()}
    </span>
  );
}
