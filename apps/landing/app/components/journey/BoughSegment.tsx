import { StaticSvg } from "~/components/StaticSvg";

import { LAST_FEATURE, mobileBoughSide, type SegmentName } from "./boughSpecs";
import { SegmentDrawing, StrandBody } from "./BoughSegmentScene";

export { mobileBoughSide, segmentHeight } from "./boughSpecs";
export type { SegmentName } from "./boughSpecs";

type BoughRole =
    | { kind: "crossing" }
    | { kind: "crown"; mobile: boolean }
    | { kind: "prelude"; mobile: boolean }
    | { kind: "feature" };

function boughRole(name: SegmentName, crossing: boolean): BoughRole {
    if (crossing) return { kind: "crossing" };
    if (name === "finale" || name === "finale-mobile") return { kind: "crown", mobile: name === "finale-mobile" };
    if (name === "prelude" || name === "prelude-mobile") return { kind: "prelude", mobile: name === "prelude-mobile" };
    return { kind: "feature" };
}

function boughVariant(role: BoughRole): string {
    switch (role.kind) {
        case "crossing":
            return "";
        case "crown":
            return role.mobile ? " bough-crown-mobile" : " bough-crown-wide";
        case "prelude":
            return role.mobile ? " bough-prelude-mobile" : " bough-prelude-wide";
        case "feature":
            return " bough-feature-wide";
        default: {
            const _exhaustive: never = role;
            return _exhaustive;
        }
    }
}

function Drawing({ name, crossing = false }: { name: SegmentName; crossing?: boolean }) {
    const role = boughRole(name, crossing);
    return (
        <StaticSvg as="div" className={`bough${boughVariant(role)}`} aria-hidden="true">
            {import.meta.env.SSR ? <SegmentDrawing name={name} crossing={crossing} /> : null}
        </StaticSvg>
    );
}

export function BoughSegment({ name }: { name: SegmentName }) {
    return name === "finale" || name === "prelude" ? (
        <>
            <Drawing name={name} />
            <Drawing name={`${name}-mobile`} />
        </>
    ) : name.endsWith("-mobile") ? (
        <Drawing name={name} />
    ) : (
        <>
            <Drawing name={name} />
            <div className="bough bough-mobile" data-side={mobileBoughSide(name)} aria-hidden="true">
                <StaticSvg className="bough-strand" viewBox="0 0 24 1000" preserveAspectRatio="none" focusable="false">
                    {import.meta.env.SSR ? <StrandBody /> : null}
                </StaticSvg>
                {name === LAST_FEATURE ? null : (
                    <div className="bough-crossing">
                        <Drawing name={name} crossing />
                    </div>
                )}
            </div>
        </>
    );
}
