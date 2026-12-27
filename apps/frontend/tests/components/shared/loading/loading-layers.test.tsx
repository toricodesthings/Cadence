import { render } from "@testing-library/react";
import { expect, it } from "vitest";
import { LoadingCityscape } from "../../../../app/components/shared/loading/LoadingCityscape";
import { LoadingDefs } from "../../../../app/components/shared/loading/LoadingDefs";
import { LoadingFrame } from "../../../../app/components/shared/loading/LoadingFrame";
import { LoadingMountains } from "../../../../app/components/shared/loading/LoadingMountains";
import { LoadingParticles } from "../../../../app/components/shared/loading/LoadingParticles";

it.each([
    ["LoadingCityscape", LoadingCityscape],
    ["LoadingDefs", LoadingDefs],
    ["LoadingFrame", LoadingFrame],
    ["LoadingMountains", LoadingMountains],
    ["LoadingParticles", LoadingParticles],
])("%s renders the same SVG", (_name, Layer) => {
    const { container } = render(
        <svg>
            <Layer />
        </svg>,
    );
    expect(container.innerHTML).toMatchSnapshot();
});
