import { useState, useSyncExternalStore } from "react";

const KEYBOARD_MIN = 120;

function subscribe(onChange: () => void) {
    const vv = window.visualViewport;
    vv?.addEventListener("resize", onChange);
    vv?.addEventListener("scroll", onChange);
    return () => {
        vv?.removeEventListener("resize", onChange);
        vv?.removeEventListener("scroll", onChange);
    };
}
const idle = () => () => undefined;

function keyboardHeight() {
    const vv = window.visualViewport;
    const keys = vv ? Math.round(window.innerHeight - vv.height) : 0;
    return keys >= KEYBOARD_MIN ? keys : 0;
}
const coveredInset = () =>
    keyboardHeight() ? Math.max(0, keyboardHeight() - Math.round(window.visualViewport!.offsetTop)) : 0;
const visibleHeight = () => (keyboardHeight() ? Math.round(window.visualViewport!.height) : 0);
const none = () => 0;

export function useKeyboardInset(active: boolean) {
    const listen = active ? subscribe : idle;
    const keys = useSyncExternalStore(listen, active ? keyboardHeight : none, none);
    const inset = useSyncExternalStore(listen, active ? coveredInset : none, none);
    const visible = useSyncExternalStore(listen, active ? visibleHeight : none, none);
    const [last, setLast] = useState(0);
    if (keys && keys !== last) setLast(keys);

    return { inset, last, aboveKeyboard: aboveKeyboardHeight(visible) };
}

export const aboveKeyboardHeight = (visible: number) =>
    visible ? `calc(${visible}px - max(0.5rem, env(safe-area-inset-top)))` : null;
