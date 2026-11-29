"use client";

import { AnimatePresence, motion, type Transition } from "motion/react";
import { Children, cloneElement, type ReactElement, type ReactNode, useId } from "react";

import { cn } from "@/lib/utils";

type Child = ReactElement<{ "data-id": string; className?: string; children?: ReactNode }>;

export type AnimatedBackgroundProps = {
  children: Child[] | Child;
  /** The selected child's data-id (controlled: the highlight follows it). */
  defaultValue?: string;
  onValueChange?: (newActiveId: string | null) => void;
  className?: string;
  transition?: Transition;
  enableHover?: boolean;
};

/**
 * Motion-Primitives' AnimatedBackground (from Hashi's route list): one highlight that slides between the children.
 * Controlled here: the parent owns the selection, so a re-ranked list never shows a stale highlight.
 */
export function AnimatedBackground({ children, defaultValue, onValueChange, className, transition, enableHover = false }: AnimatedBackgroundProps) {
  const uniqueId = useId();
  const activeId = defaultValue ?? null;

  return Children.map(children, (child: Child, index) => {
    const id = child.props["data-id"];
    const interactionProps = enableHover
      ? { onMouseEnter: () => onValueChange?.(id), onMouseLeave: () => onValueChange?.(null) }
      : { onClick: () => onValueChange?.(id) };

    return cloneElement(
      child,
      {
        key: index,
        className: cn("relative inline-flex", child.props.className),
        "data-checked": activeId === id ? "true" : "false",
        ...interactionProps,
      } as unknown as Partial<Child["props"]>,
      <>
        <AnimatePresence initial={false}>
          {activeId === id && (
            <motion.div
              layoutId={`background-${uniqueId}`}
              className={cn("absolute inset-0", className)}
              {...(transition ? { transition } : {})}
              initial={{ opacity: 1 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            />
          )}
        </AnimatePresence>
        <div className="relative z-10 w-full">{child.props.children}</div>
      </>,
    );
  });
}
