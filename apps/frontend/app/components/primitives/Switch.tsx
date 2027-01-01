import * as React from "react";
import * as SwitchPrimitives from "@radix-ui/react-switch";
import { cn } from "../../lib/utils";

const Switch = ({ className, ...props }: React.ComponentProps<typeof SwitchPrimitives.Root>) => (
    <SwitchPrimitives.Root
        className={cn(
            "group peer relative inline-flex h-11 w-11 shrink-0 cursor-pointer items-center rounded-full pointer-coarse:w-[51px] transition-colors disabled:cursor-not-allowed disabled:opacity-50",
            "after:absolute after:left-1 after:h-5 after:w-9 after:rounded-full after:border after:border-transparent after:shadow-sm after:transition-colors",
            "pointer-coarse:after:left-0 pointer-coarse:after:h-[31px] pointer-coarse:after:w-[51px]",
            "data-[state=checked]:after:bg-accent-primary data-[state=unchecked]:after:bg-wash/10 data-[state=unchecked]:after:border-wash/5",
            className,
        )}
        {...props}
    >
        <SwitchPrimitives.Thumb
            className={cn(
                "pointer-events-none relative z-10 ml-1.5 block h-4 w-4 rounded-full bg-twilight-text shadow-sm ring-0 [transition:translate_var(--spring-snap),scale_var(--spring-snap),filter_var(--duration-fast)] data-[state=checked]:translate-x-4 data-[state=unchecked]:translate-x-0 group-active:scale-x-125 group-active:brightness-110",
                "pointer-coarse:ml-0.5 pointer-coarse:size-[27px] pointer-coarse:data-[state=checked]:translate-x-5",
            )}
        />
    </SwitchPrimitives.Root>
);

export { Switch };
