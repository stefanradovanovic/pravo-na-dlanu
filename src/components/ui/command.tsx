"use client";

import type { ComponentProps } from "react";
import * as Primitive from "@ui-sdk/react/command";
import { cn } from "cn";

const { Command, CommandEmpty, CommandList } = Primitive;

function CommandInput({
  className,
  ...props
}: ComponentProps<typeof Primitive.CommandInput>) {
  return (
    <Primitive.CommandInput {...props} className={cn("ui-input", className)} />
  );
}

function CommandItem({
  className,
  ...props
}: ComponentProps<typeof Primitive.CommandItem>) {
  return (
    <Primitive.CommandItem
      {...props}
      className={cn("ui-command-item", className)}
    />
  );
}

export { Command, CommandEmpty, CommandInput, CommandItem, CommandList };
