export const INTRO_KEY = "cadence-intro";

const HOLD = "data-hero-hold";

const HOLD_MAX_MS = 8000;

const LOAD_GRACE_MS = 1500;

export const HEAD_SCRIPT = `try{var d=document.documentElement,r=function(){d.removeAttribute("${HOLD}")};d.setAttribute("${HOLD}","");setTimeout(r,${HOLD_MAX_MS});addEventListener("load",function(){setTimeout(r,${LOAD_GRACE_MS})});["pointerdown","keydown","touchstart","scroll"].forEach(function(e){addEventListener(e,r,{once:true,passive:true})});d.setAttribute(sessionStorage.getItem("${INTRO_KEY}")?"data-hero-return":"data-hero-logo","")}catch(e){}`;

const root = () => document.documentElement;

export function startIntro() {
    root().removeAttribute(HOLD);
}

function logoDrawn(): Promise<unknown> {
    const draw = document.querySelector(".hero-logo-ink")?.getAnimations()[0];
    return draw ? draw.finished.catch(() => undefined) : Promise.resolve();
}

export function releaseIntro(): () => void {
    let cancelled = false;
    const idle = () =>
        new Promise<void>((resolve) => {
            if (typeof window.requestIdleCallback === "function")
                window.requestIdleCallback(() => resolve(), { timeout: 600 });
            else window.setTimeout(resolve, 50);
        });
    void Promise.all([document.fonts.ready.then(idle), logoDrawn()]).then(() => {
        if (!cancelled) requestAnimationFrame(startIntro);
    });
    return () => {
        cancelled = true;
    };
}

export function onIntroStart(fn: () => void): () => void {
    if (!root().hasAttribute(HOLD)) {
        fn();
        return () => {};
    }
    const mo = new MutationObserver(() => {
        if (root().hasAttribute(HOLD)) return;
        mo.disconnect();
        fn();
    });
    mo.observe(root(), { attributes: true, attributeFilter: [HOLD] });
    return () => mo.disconnect();
}
