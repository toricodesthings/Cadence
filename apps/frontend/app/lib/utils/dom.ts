export const isFloatingFocus = (target: EventTarget | null): boolean =>
    target instanceof HTMLElement &&
    Boolean(target.closest('[data-cadence-popover-content="true"], [data-cadence-dialog-content="true"]'));

export function fitHeight(el: HTMLElement, cap = Infinity, reset = "auto") {
    el.style.height = reset;
    el.style.height = `${Math.min(el.scrollHeight, cap)}px`;
}
