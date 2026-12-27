import { LoadingDefs } from "./LoadingDefs";
import { LoadingSky, LoadingSkyMotion } from "./LoadingSky";
import { LoadingMountains } from "./LoadingMountains";
import { LoadingCityscape } from "./LoadingCityscape";
import { LoadingWater } from "./LoadingWater";
import { LoadingLanterns } from "./LoadingLanterns";
import { LoadingParticles } from "./LoadingParticles";
import { LoadingFrame } from "./LoadingFrame";

export function LoadingBackdrop() {
    return (
        <>
            <div className="loading-stage" aria-hidden="true">
                <svg className="ls-layer" viewBox="0 0 1920 1080" xmlns="http://www.w3.org/2000/svg">
                    <LoadingDefs />
                    <LoadingSky />
                </svg>
                <LoadingSkyMotion />
                <LoadingMountains />
                <LoadingLanterns plane="far" />
                <LoadingCityscape />
                <LoadingWater />
                <LoadingLanterns plane="near" />
            </div>
            <LoadingParticles />
            <div className="ls-fly-frame" aria-hidden="true">
                <LoadingFrame />
            </div>
            <div className="ls-vignette" aria-hidden="true" />
        </>
    );
}
