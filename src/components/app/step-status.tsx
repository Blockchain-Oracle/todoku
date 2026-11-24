import type { TxStep } from "@/hooks/use-tx-flow";
import { stepLabel } from "@/hooks/use-tx-flow";

/**
 * Where a wallet action stands ("Confirm in wallet…", "Confirming on QIE…"), read out as it changes. It sits under
 * the button, which keeps its own label and shows a spinner, so the button never changes meaning or width.
 */
export function StepStatus({ step, className }: { step: TxStep; className?: string }) {
  const text = stepLabel(step, "");
  return (
    <p role="status" className={className ?? "min-h-5 text-center text-sm text-muted-foreground"}>
      {text}
    </p>
  );
}
