"use client";

import { ArrowUpRight, X } from "lucide-react";

import {
  Stepper,
  StepperDescription,
  StepperIndicator,
  StepperItem,
  StepperSeparator,
  StepperTitle,
  StepperTrigger,
} from "@/components/ui/stepper";
import type { TimelineStep } from "@/lib/order-copy";
import { cn } from "@/lib/utils";

/**
 * The order's timeline on Origin UI's vertical stepper (originui/stepper): finished steps show a tick, the live
 * step spins, a failed step shows a cross. Each step carries its time and the transaction behind it.
 */

const time = new Intl.DateTimeFormat("en-NG", { hour: "numeric", minute: "2-digit", second: "2-digit" });

export function OrderTimeline({ steps }: { steps: TimelineStep[] }) {
  // A failed step is behind us too: the money moved on to the refund, so the line carries through it.
  const active = steps.findIndex((s) => s.state === "active" || s.state === "todo");
  const value = active === -1 ? steps.length + 1 : active + 1;

  return (
    <Stepper value={value} orientation="vertical" className="w-full">
      {steps.map((step, i) => {
        const n = i + 1;
        return (
          <StepperItem
            key={step.title}
            step={n}
            completed={step.state === "done" || step.state === "failed"}
            loading={step.state === "active"}
            className="relative items-start not-last:flex-1"
          >
            <StepperTrigger asChild>
              <div className={cn("flex items-start gap-3", n < steps.length && "pb-8")}>
                {step.state === "failed" ? (
                  <StepperIndicator
                    asChild
                    className="bg-destructive text-white data-[state=active]:bg-destructive data-[state=completed]:bg-destructive"
                  >
                    <X className="size-3.5" />
                  </StepperIndicator>
                ) : (
                  <StepperIndicator
                    className={cn(
                      step.good &&
                        (step.refund
                          ? "data-[state=completed]:bg-refund-surface data-[state=completed]:text-refund"
                          : "data-[state=completed]:bg-success data-[state=completed]:text-success-foreground"),
                    )}
                  />
                )}
                <div className="-mt-0.5 min-w-0 space-y-0.5 text-left">
                  <StepperTitle
                    className={cn("text-[15px]", step.state === "todo" ? "text-muted-foreground" : "font-semibold")}
                  >
                    {step.title}
                  </StepperTitle>
                  {step.description ? (
                    <StepperDescription className="text-sm">{step.description}</StepperDescription>
                  ) : null}
                  {step.at || step.href ? (
                    <p className="flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
                      {step.at ? <time dateTime={step.at}>{time.format(new Date(step.at))}</time> : null}
                      {step.href ? (
                        <a
                          href={step.href}
                          target="_blank"
                          rel="noreferrer"
                          className="hit-44 inline-flex items-center gap-0.5 font-semibold text-foreground underline-offset-4 hover:underline"
                        >
                          {step.hrefLabel ?? "Transaction"} on QIE <ArrowUpRight className="size-3" />
                        </a>
                      ) : null}
                    </p>
                  ) : null}
                </div>
              </div>
            </StepperTrigger>
            {n < steps.length ? (
              <StepperSeparator className="absolute inset-y-0 left-3 top-[calc(1.5rem+0.25rem)] -order-1 m-0 -translate-x-1/2 bg-border group-data-[orientation=vertical]/stepper:h-[calc(100%-1.5rem-0.5rem)] group-data-[state=completed]/step:bg-primary" />
            ) : null}
          </StepperItem>
        );
      })}
    </Stepper>
  );
}
