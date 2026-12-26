import { StaticSvg } from "~/components/StaticSvg";

import type { SegmentName } from "./boughSpecs";
import { SegmentDrawing } from "./BoughSegmentScene";

export { segmentHeight } from "./boughSpecs";
export type { SegmentName } from "./boughSpecs";

type BoughRole = { kind: "crossing" } | { kind: "crown"; mobile: boolean } | { kind: "prelude" } | { kind: "feature" };

function boughRole(name: SegmentName, crossing: boolean): BoughRole {
    if (crossing) return { kind: "crossing" };
    if (name === "finale" || name === "finale-mobile") return { kind: "crown", mobile: name === "finale-mobile" };
    if (name === "prelude") return { kind: "prelude" };
    return { kind: "feature" };
}

function boughVariant(role: BoughRole): string {
    switch (role.kind) {
        case "crossing":
            return "";
        case "crown":
            return role.mobile ? " bough-crown-mobile" : " bough-crown-wide";
        case "prelude":
            return " bough-prelude-wide";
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
    return (
        <>
            <Drawing name={name} />
            {name === "finale" ? (
                <Drawing name="finale-mobile" />
            ) : name === "prelude" ? null : (
                <div className="bough-crossing" aria-hidden="true">
                    <Drawing name={name} crossing />
                </div>
            )}
        </>
    );
}
