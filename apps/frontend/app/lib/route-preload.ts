export const ROUTE_FILES_MARKER = "/*__ROUTE_FILES__*/ {}";

export const ROUTE_PRELOAD_SCRIPT = `(function(){var f=(${ROUTE_FILES_MARKER})[location.pathname.split('/')[1]];if(Array.isArray(f))f.forEach(function(h){var l=document.createElement('link');l.rel='modulepreload';l.href=h;document.head.appendChild(l)})})()`;
