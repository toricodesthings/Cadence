import { startTransition, useEffect, useState, type ReactNode } from "react";
import { domAnimation, LazyMotion, type FeatureBundle } from "framer-motion";
import { revealing } from "../shared/Loading";

export function MotionFeatures({ children }: { children: ReactNode }) {
    const [features, setFeatures] = useState<FeatureBundle>(() => domAnimation);
    useEffect(() => {
        void revealing
            .then(() => import("../../lib/motion-max"))
            .then(({ allMotion }) => startTransition(() => setFeatures(allMotion)))
            .catch(() => undefined);
    }, []);
    return (
        <LazyMotion features={features} strict>
            {children}
        </LazyMotion>
    );
}
