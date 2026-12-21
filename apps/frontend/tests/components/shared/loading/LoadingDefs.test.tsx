import { render } from "@testing-library/react";
import { expect, it } from "vitest";
import { LoadingDefs } from "../../../../app/components/shared/loading/LoadingDefs";

it("renders the same SVG", () => {
    const { container } = render(
        <svg>
            <LoadingDefs />
        </svg>,
    );
    expect(container.innerHTML).toMatchSnapshot();
});
