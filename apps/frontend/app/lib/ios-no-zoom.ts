// iOS Safari zooms into a field under 16px unless the viewport caps the scale; pinch zoom still works there.
// It adds a tag because React hydration replaces an edited one with a fresh copy that would then win.
export const IOS_NO_ZOOM_SCRIPT = `(function(){if(/iP(hone|ad|od)/.test(navigator.userAgent)||(navigator.maxTouchPoints>1&&/Mac/.test(navigator.userAgent))){var v=document.querySelector('meta[name=viewport]');if(!v)return;var m=v.cloneNode();m.content+=', maximum-scale=1';document.head.appendChild(m);}})()`;
