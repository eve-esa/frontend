"use client";

import * as React from "react";
import * as SelectPrimitive from "@radix-ui/react-select";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faChevronDown,
  faChevronUp,
  faCheck,
} from "@fortawesome/free-solid-svg-icons";

import { cn } from "@/lib/utils";

function Select({
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Root>) {
  return <SelectPrimitive.Root data-slot="select" {...props} />;
}

function SelectGroup({
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Group>) {
  return <SelectPrimitive.Group data-slot="select-group" {...props} />;
}

// Group heading. Secondary text in both themes: natural-200 is the dark
// secondary tone and Deep Space -1 (#335E6F) in light, so no hex here.
function SelectLabel({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Label>) {
  return (
    <SelectPrimitive.Label
      data-slot="select-label"
      className={cn(
        "px-2 py-1.5 text-xs font-semibold text-natural-200",
        className
      )}
      {...props}
    />
  );
}

function SelectValue({
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Value>) {
  return <SelectPrimitive.Value data-slot="select-value" {...props} />;
}

function SelectTrigger({
  className,
  size = "default",
  children,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Trigger> & {
  size?: "sm" | "default";
}) {
  return (
    <SelectPrimitive.Trigger
      data-slot="select-trigger"
      data-size={size}
      className={cn(
        // Filled with no border in both themes. Light: the white fill would
        // vanish on the white panels, so it takes the highlight fill
        // (#E8ECEF), and the placeholder the secondary text tone (6.0:1 on
        // it; the shared placeholder grey is 3.9:1 there). A caller that
        // keeps a white, bordered trigger overrides both light classes.
        "data-[placeholder]:text-primary-50 flex w-full items-center justify-between gap-2 rounded-lg bg-neutral-900 in-data-[theme=light]:bg-highlight in-data-[theme=light]:[--color-placeholder:var(--color-natural-200)] p-3 text-sm whitespace-nowrap cursor-pointer outline-none",
        className
      )}
      {...props}
    >
      <div className="w-full max-w-[90%] truncate text-start text-md">{children}</div>
      <SelectPrimitive.Icon asChild>
        <FontAwesomeIcon
          icon={faChevronDown}
          className="size-4 !text-natural-50"
        />
      </SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
  );
}

function SelectContent({
  className,
  children,
  position = "popper",
  portalled = true,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Content> & {
  portalled?: boolean;
}) {
  const content = (
    <SelectPrimitive.Content
      data-slot="select-content"
      className={cn(
        "bg-neutral-900 text-neutral-200 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 relative z-50 min-w-[8rem] origin-(--radix-select-content-transform-origin) overflow-x-hidden overflow-y-auto rounded-lg border border-control shadow-md",
        // Popper: never taller than the room Radix measures between the trigger
        // and the viewport edge, so the menu scrolls inside instead of leaving
        // the screen. Item-aligned keeps the fixed cap.
        position === "popper"
          ? "max-h-[min(400px,var(--radix-select-content-available-height))]"
          : "max-h-[400px]",
        position === "popper" &&
          "data-[side=bottom]:translate-y-1 data-[side=left]:-translate-x-1 data-[side=right]:translate-x-1 data-[side=top]:-translate-y-1",
        className
      )}
      position={position}
      {...props}
    >
      <SelectScrollUpButton />
      <SelectPrimitive.Viewport
        className={cn(
          "p-1",
          position === "popper" &&
            "h-[var(--radix-select-trigger-height)] w-full min-w-[var(--radix-select-trigger-width)] scroll-my-1"
        )}
      >
        {children}
      </SelectPrimitive.Viewport>
      <SelectScrollDownButton />
    </SelectPrimitive.Content>
  );

  if (!portalled) {
    return content;
  }

  return <SelectPrimitive.Portal>{content}</SelectPrimitive.Portal>;
}

function SelectItem({
  className,
  children,
  description,
  "aria-describedby": describedBy,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Item> & {
  // A second, muted line. It sits outside ItemText on purpose, so the
  // trigger keeps showing the one-line label of the selected item. The item
  // points at it, so a screen reader reads it as the option's description.
  description?: React.ReactNode;
}) {
  const descriptionId = React.useId();
  return (
    <SelectPrimitive.Item
      data-slot="select-item"
      className={cn(
        "focus:bg-primary-500 [&_svg:not([class*='text-'])]:text-muted-foreground relative flex w-full cursor-pointer items-center gap-2 rounded-md py-1.5 pr-8 pl-2 text-sm outline-hidden select-none [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 *:[span]:last:flex *:[span]:last:items-center *:[span]:last:gap-2 *:[span]:last:text-md",
        // With a description the text span is no longer the last child, so it
        // loses the rule above that sets the item text size. Radix drops a
        // className on ItemText, so target its span (the one with an id) here.
        description ? "flex-col items-start gap-0 [&>span[id]]:text-md" : null,
        // Radix skips a disabled item on hover and keyboard; make it look so.
        "data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50",
        className
      )}
      aria-describedby={
        description
          ? [describedBy, descriptionId].filter(Boolean).join(" ")
          : describedBy
      }
      {...props}
    >
      <span className="absolute right-2 flex size-3.5 items-center justify-center">
        <SelectPrimitive.ItemIndicator>
          <FontAwesomeIcon icon={faCheck} className="size-4" />
        </SelectPrimitive.ItemIndicator>
      </span>
      <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
      {description ? (
        <div
          id={descriptionId}
          data-slot="select-item-description"
          className="max-w-full truncate text-xs text-natural-200"
        >
          {description}
        </div>
      ) : null}
    </SelectPrimitive.Item>
  );
}

function SelectSeparator({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Separator>) {
  return (
    <SelectPrimitive.Separator
      data-slot="select-separator"
      className={cn("pointer-events-none -mx-1 my-1 h-px bg-control/60", className)}
      {...props}
    />
  );
}

function SelectScrollUpButton({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.ScrollUpButton>) {
  return (
    <SelectPrimitive.ScrollUpButton
      data-slot="select-scroll-up-button"
      className={cn(
        "flex cursor-default items-center justify-center p-2",
        className
      )}
      {...props}
    >
      <FontAwesomeIcon icon={faChevronUp} className="size-4" />
    </SelectPrimitive.ScrollUpButton>
  );
}

function SelectScrollDownButton({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.ScrollDownButton>) {
  return (
    <SelectPrimitive.ScrollDownButton
      data-slot="select-scroll-down-button"
      className={cn(
        "flex cursor-default items-center justify-center p-2",
        className
      )}
      {...props}
    >
      <FontAwesomeIcon icon={faChevronDown} className="size-4" />
    </SelectPrimitive.ScrollDownButton>
  );
}

export {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectScrollDownButton,
  SelectScrollUpButton,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
};
