import { render } from "@testing-library/react";
import { expect, it } from "vitest";
import { LoadingParticles } from "../../../../app/components/shared/loading/LoadingParticles";

it("renders the same SVG", () => {
    const { container } = render(
        <svg>
            <LoadingParticles />
        </svg>,
    );
    expect(container.innerHTML).toMatchSnapshot();
});
