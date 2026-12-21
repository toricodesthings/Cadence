import { render } from "@testing-library/react";
import { expect, it } from "vitest";
import { LoadingFrame } from "../../../../app/components/shared/loading/LoadingFrame";

it("renders the same SVG", () => {
    const { container } = render(
        <svg>
            <LoadingFrame />
        </svg>,
    );
    expect(container.innerHTML).toMatchSnapshot();
});
