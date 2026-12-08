import type { AuthSessionData } from "./session";
import { WORKSPACE_PREFIXES } from "./workspace-path";

export type PrefetchedSession = AuthSessionData | null;

declare global {
    interface Window {
        __cadenceSession?: Promise<PrefetchedSession>;
    }
}

const paths = WORKSPACE_PREFIXES.filter((prefix) => prefix !== "/")
    .map((prefix) => prefix.slice(1))
    .join("|");

export const SESSION_PREFETCH_SCRIPT = `(function(){if(!/^\\/($|(${paths})(\\/|$))/.test(location.pathname))return;try{var run=function(){return fetch('/api/v1/session/token',{method:'POST',credentials:'include',cache:'no-store'}).then(function(r){if(!r.ok)return null;return r.json().then(function(p){var d=p&&p.data;if(!d||!d.token||!d.user||!d.user.sub)return null;return{user:{id:d.user.sub,email:d.user.email||null,image:d.user.picture||null},session:{token:d.token}}})})};window.__cadenceSession=(navigator.locks&&navigator.locks.request?navigator.locks.request('cadence-auth-refresh',run):run()).catch(function(){return null})}catch(e){}})()`;

export function takePrefetchedSession(): Promise<PrefetchedSession> | null {
    if (!window.__cadenceSession) return null;
    const session = window.__cadenceSession;
    delete window.__cadenceSession;
    return session;
}
