import { startTransition, useEffect, useState, type ReactNode } from "react";
import { domAnimation, LazyMotion, type FeatureBundle } from "framer-motion";
import { keepLoading, loadQuietly } from "../../lib/utils/load-part";
import { revealing } from "../shared/Loading";

export function MotionFeatures({ children }: { children: ReactNode }) {
    const [features, setFeatures] = useState<FeatureBundle>(() => domAnimation);
    useEffect(() => {
        void revealing
            .then(() => keepLoading(() => import("../../lib/motion-max"), loadQuietly))
            .then(({ allMotion }) => startTransition(() => setFeatures(allMotion)));
    }, []);
    return (
        <LazyMotion features={features} strict>
            {children}
        </LazyMotion>
    );
}
