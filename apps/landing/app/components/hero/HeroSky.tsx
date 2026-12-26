import { StaticSvg } from "~/components/StaticSvg";

import { HeroSkyStage } from "./HeroSkyStage";

export function HeroSky() {
    return (
        <>
            <div className="hero-layer hero-dusk" aria-hidden="true" />
            <div className="hero-layer hero-night" aria-hidden="true">
                <span />
                <span />
                <span />
            </div>
            <StaticSvg as="div" className="hero-stage" data-depth={4} aria-hidden="true">
                {import.meta.env.SSR ? <HeroSkyStage /> : null}
            </StaticSvg>
        </>
    );
}
