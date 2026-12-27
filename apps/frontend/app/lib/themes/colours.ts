import { lazyModule } from "../../hooks/core/use-lazy-module";

export const colours = lazyModule(async () => {
    const [tokens, palette] = await Promise.all([import("./background-tokens"), import("./image-palette")]);
    return { ...tokens, ...palette };
});

export type Colours = NonNullable<ReturnType<typeof colours.now>>;
