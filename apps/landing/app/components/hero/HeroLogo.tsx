import logoSvg from "../../../public/cadence-logo.svg?raw";
import { StaticSvg } from "~/components/StaticSvg";

const STROKE = /<use href="(#lg-[\w-]+)" stroke="url\([^"]+"[^>]*\/>/g;
const litLogo = () => logoSvg.replace(STROKE, '$&<use href="$1" class="hero-logo-core"/>');

export function HeroLogo() {
    return (
        <StaticSvg as="div" className="hero-logo" aria-hidden="true">
            {import.meta.env.SSR ? (
                <div className="hero-logo-ink" dangerouslySetInnerHTML={{ __html: litLogo() }} />
            ) : null}
        </StaticSvg>
    );
}
