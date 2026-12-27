import { loadPart } from "../utils/load-part";
import { lazyModule } from "../../hooks/core/use-lazy-module";

export const colours = lazyModule(async () => {
    const [tokens, palette] = await Promise.all([
        loadPart(() => import("./background-tokens")),
        loadPart(() => import("./image-palette")),
    ]);
    return { ...tokens, ...palette };
});

export type Colours = NonNullable<ReturnType<typeof colours.now>>;
