import { SIGN_IN_ATTEMPT_KEY, SIGN_IN_RETRY_MS, type AuthSessionData } from "./session";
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

// A 401 on a workspace path leaves for Mistwood before the app boots, unless a sign-in just bounced (see signInJustBounced).
export const SESSION_PREFETCH_SCRIPT = `(function(){if(!/^\\/($|(${paths})(\\/|$))/.test(location.pathname))return;try{var leave=function(){var k=${JSON.stringify(SIGN_IN_ATTEMPT_KEY)},n=Date.now();try{var at=Number(sessionStorage.getItem(k));if(at>0&&n-at<${SIGN_IN_RETRY_MS})return;sessionStorage.setItem(k,String(n))}catch(e){return}location.replace('/api/v1/session/sign-in?return='+encodeURIComponent(location.pathname+location.search))};var run=function(){return fetch('/api/v1/session/token',{method:'POST',credentials:'include',cache:'no-store'}).then(function(r){if(r.status===401)leave();if(!r.ok)return null;return r.json().then(function(p){var d=p&&p.data;if(!d||!d.token||!d.user||!d.user.sub)return null;return{user:{id:d.user.sub,email:d.user.email||null,image:d.user.picture||null},session:{token:d.token}}})})};window.__cadenceSession=(navigator.locks&&navigator.locks.request?navigator.locks.request('cadence-auth-refresh',run):run()).catch(function(){return null})}catch(e){}})()`;

export function takePrefetchedSession(): Promise<PrefetchedSession> | null {
    if (!window.__cadenceSession) return null;
    const session = window.__cadenceSession;
    delete window.__cadenceSession;
    return session;
}
