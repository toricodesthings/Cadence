import { render } from "@testing-library/react";
import { expect, it } from "vitest";
import { LoadingCityscape } from "../../../../app/components/shared/loading/LoadingCityscape";

it("renders the same SVG", () => {
    const { container } = render(
        <svg>
            <LoadingCityscape />
        </svg>,
    );
    expect(container.innerHTML).toMatchSnapshot();
});
