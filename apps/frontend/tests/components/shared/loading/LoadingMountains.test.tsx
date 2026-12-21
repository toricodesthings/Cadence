import { render } from "@testing-library/react";
import { expect, it } from "vitest";
import { LoadingMountains } from "../../../../app/components/shared/loading/LoadingMountains";

it("renders the same SVG", () => {
    const { container } = render(
        <svg>
            <LoadingMountains />
        </svg>,
    );
    expect(container.innerHTML).toMatchSnapshot();
});
