import { cva, type VariantProps } from "class-variance-authority";
import type { ButtonHTMLAttributes } from "react";

export const buttonVariants = cva(
  "devin-button inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md transition-colors disabled:pointer-events-none disabled:opacity-40",
  {
    variants: {
      variant: {
        default: "btn-primary",
        outline: "btn-outline",
        ghost: "btn-ghost",
        destructive: "btn-destructive",
      },
      size: { default: "btn-md", sm: "btn-sm", icon: "btn-icon" },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

type Props = ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof buttonVariants>;

export function Button({ className, variant, size, type = "button", ...props }: Props) {
  return <button className={buttonVariants({ variant, size, className })} type={type} {...props} />;
}
