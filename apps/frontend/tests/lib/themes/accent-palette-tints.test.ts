import { expect, it } from "vitest";
import { ACCENT_PALETTES } from "../../../app/lib/themes/accent-palettes";

it("derived tints keep the exact palette values", () => {
    expect(ACCENT_PALETTES).toMatchSnapshot();
});
