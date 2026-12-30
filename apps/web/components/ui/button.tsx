import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex min-h-[44px] min-w-[44px] items-center justify-center whitespace-nowrap rounded-lg text-sm font-semibold transition-[transform,opacity,background-color,border-color,box-shadow] [transition-duration:160ms] [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] motion-safe:active:scale-[0.98] motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0084FF] focus-visible:ring-offset-2 dark:focus-visible:ring-sky-400 dark:focus-visible:ring-offset-[#141923] disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        default:
          'bg-[#005CB8] text-white hover:bg-[#004A96] dark:bg-[#0284c7] dark:hover:bg-[#0ea5e9] motion-safe:hover:-translate-y-px',
        destructive:
          'bg-rose-600 text-white hover:bg-rose-700 dark:bg-rose-600 dark:hover:bg-rose-500 motion-safe:hover:-translate-y-px',
        outline:
          'border border-[#DCE8F8] bg-white text-[#16357A] hover:bg-[#F2F7FF] hover:border-[#C8DCF4] hover:text-[#005CB8] dark:border-white/15 dark:bg-[#252e40] dark:text-slate-100 dark:hover:bg-[#2a3449] dark:hover:border-sky-400/40 dark:hover:text-sky-300',
        secondary:
          'bg-[#F2F7FF] text-[#16357A] hover:bg-[#E0F4FF] dark:bg-[#252e40] dark:text-slate-100 dark:hover:bg-[#2a3449]',
        ghost:
          'text-[#16357A] hover:bg-[#F2F7FF] hover:text-[#005CB8] dark:text-slate-200 dark:hover:bg-[#252e40] dark:hover:text-sky-300',
        link: 'text-[#005CB8] underline-offset-4 hover:underline dark:text-sky-300',
      },
      size: {
        default: 'h-11 px-4 py-2',
        sm: 'h-10 rounded-lg px-3',
        lg: 'h-11 rounded-lg px-8',
        icon: 'h-11 w-11',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />;
  },
);
Button.displayName = 'Button';

export { Button };
