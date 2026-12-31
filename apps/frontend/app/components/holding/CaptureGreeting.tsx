import type { CSSProperties } from "react";
import { Inbox } from "lucide-react";
import { dayPeriodOf, getTimeBasedGreeting } from "../../lib/constants/greetings";
import { skyWarmth, useWeather } from "../../hooks/environment/use-weather";
import { useMinuteClock } from "../../hooks/ui/use-realtime-clock";
import { useAuthState } from "../../hooks/auth/use-auth-state";
import { useSettings } from "../../hooks/core/use-settings";
import { useShellMode } from "../../hooks/ui/use-shell-mode";

type SkyStyle = CSSProperties & { "--sky-warmth": string };

function firstName(profileName: string | null | undefined, accountName: string | null | undefined) {
    return (profileName?.trim() || accountName?.trim())?.split(/\s+/)[0];
}

function useGreeting() {
    const { session } = useAuthState();
    const { data: settings } = useSettings();
    const { weather, status } = useWeather();
    const now = useMinuteClock();
    const name = firstName(settings?.profile?.name, session?.user?.name);
    const greeting = getTimeBasedGreeting(now, name);
    const named = Boolean(name && greeting.endsWith(name));
    const text = (
        <>
            {named ? greeting.slice(0, -name!.length) : greeting}
            {named && <span className="text-accent-primary">{name}</span>}
        </>
    );
    const period = dayPeriodOf(now);
    const readyWeather = status === "ready" ? weather : null;
    const warmth = skyWarmth(period, readyWeather);
    const skyStyle: SkyStyle = { "--sky-warmth": `${warmth}%` };
    return { text, period, weather: readyWeather, weatherStatus: status, skyStyle };
}

export function CaptureGreeting({ className = "" }: { className?: string }) {
    const { text, weather, skyStyle } = useGreeting();
    return (
        <p
            className={`flex min-w-0 items-center gap-2 text-[13px] leading-5 text-twilight-text-muted ${className}`.trim()}
        >
            <span className="truncate">{text}</span>
            {weather && (
                <span className="inline-flex shrink-0 items-center gap-1.5 animate-in fade-in duration-500 motion-reduce:animate-none">
                    <span aria-hidden="true" className="text-twilight-text-muted/60">
                        ·
                    </span>
                    <weather.icon
                        size={13}
                        strokeWidth={1.75}
                        aria-hidden="true"
                        className="capture-sky-tone"
                        style={skyStyle}
                    />
                    <span className="tabular-nums">{weather.temp}°</span>
                    <span className="sr-only sm:not-sr-only">{weather.condition}</span>
                </span>
            )}
        </p>
    );
}

type Sky = ReturnType<typeof useGreeting> & { isPhone: boolean };

function clearSkyTile({ isPhone, period, weather, weatherStatus, skyStyle }: Omit<Sky, "text">) {
    const showSkyWeather = Boolean(weather) || weatherStatus === "loading";
    return (
        <div
            data-period={period}
            style={skyStyle}
            className={`capture-sky-tone capture-sky flex shrink-0 flex-col items-center justify-center ${
                showSkyWeather ? (isPhone ? "min-h-30 min-w-30 px-4 py-3" : "min-h-34 min-w-34 px-5 py-3.5") : "size-24"
            }`}
            aria-hidden={!weather}
        >
            {weather ? (
                <span className="flex flex-col items-center animate-in fade-in duration-500 motion-reduce:animate-none">
                    <weather.icon size={isPhone ? 28 : 32} strokeWidth={1.5} aria-hidden="true" />
                    <span className="mt-1.5 font-display text-[clamp(1.25rem,1.05rem+0.65vw,1.5rem)] font-semibold leading-none tracking-tight tabular-nums text-twilight-text">
                        {weather.temp}°
                    </span>
                    <span className="mt-1 text-[0.8125rem] leading-tight text-twilight-text-soft">
                        {weather.condition}
                    </span>
                </span>
            ) : weatherStatus === "loading" ? null : (
                <Inbox size={24} strokeWidth={1.5} aria-hidden="true" className="opacity-85" />
            )}
        </div>
    );
}

function clearWindow({
    variant,
    isPhone,
    text,
    period,
    weather,
    weatherStatus,
    skyStyle,
}: Sky & { variant: "clear" | "board-clear" }) {
    const boardClear = variant === "board-clear" && !isPhone;
    const clearSky = clearSkyTile({ isPhone, period, weather, weatherStatus, skyStyle });
    const heading = (
        <p className="max-w-[24ch] text-balance font-display text-[clamp(1.5rem,1.25rem+0.85vw,1.875rem)] font-semibold leading-[1.2] tracking-tight text-twilight-text">
            {text}
        </p>
    );
    const subtitle = (
        <p className="max-w-[36ch] text-pretty text-sm leading-relaxed text-twilight-text-soft">
            All clear. Add a thought or task whenever you need.
        </p>
    );
    if (boardClear) {
        return (
            <div
                data-capture-clear="board"
                className="surface-card flex min-h-72 flex-1 flex-row items-center justify-center gap-5 rounded-[28px] px-8 py-12 text-left animate-in fade-in duration-300 motion-reduce:animate-none"
            >
                <div className="flex min-w-0 flex-col items-start gap-1.5">
                    {heading}
                    {subtitle}
                </div>
                {clearSky}
            </div>
        );
    }
    return (
        <div
            data-capture-clear="list"
            className={`flex flex-col items-center justify-center gap-3 px-6 text-center animate-in fade-in duration-300 motion-reduce:animate-none ${isPhone ? "py-12" : "py-16"} ${variant === "board-clear" ? "flex-1" : ""}`}
        >
            {clearSky}
            {heading}
            {subtitle}
        </div>
    );
}

export function CaptureWindow({ variant }: { variant: "band" | "empty" | "clear" | "board-clear" }) {
    const { text, period, weather, weatherStatus, skyStyle } = useGreeting();
    const { isPhone } = useShellMode();
    if (variant === "clear" || variant === "board-clear") {
        return clearWindow({ variant, isPhone, text, period, weather, weatherStatus, skyStyle });
    }
    const empty = variant === "empty";
    const sky = (
        <div
            data-period={period}
            style={skyStyle}
            className={`capture-sky-tone capture-sky flex shrink-0 items-center justify-center ${empty ? "size-24 flex-col" : "px-3 py-1"}`}
            aria-hidden={!weather}
        >
            {weather ? (
                <span
                    className={`flex items-center animate-in fade-in duration-500 motion-reduce:animate-none ${empty ? "flex-col" : "gap-1.5"}`}
                >
                    <weather.icon size={empty ? 26 : 22} strokeWidth={empty ? 1.6 : 1.75} aria-hidden="true" />
                    <span
                        className={`tabular-nums text-twilight-text ${empty ? "mt-0.5 text-[13px] font-medium" : "font-display text-[22px] font-semibold leading-tight tracking-tight"}`}
                    >
                        {weather.temp}°
                    </span>
                    <span className="sr-only">{weather.condition}</span>
                </span>
            ) : null}
        </div>
    );
    if (empty) {
        return (
            <div className="flex flex-col items-center gap-3 px-6 py-8 text-center">
                {sky}
                <p className="font-display text-[22px] font-semibold leading-tight tracking-tight text-twilight-text">
                    {text}
                </p>
                <p className="text-sm text-twilight-text-soft">Nothing new. Add a thought whenever you need.</p>
            </div>
        );
    }
    return (
        <div className="flex items-center gap-3 pb-1 pl-1">
            <p className="line-clamp-2 min-w-0 flex-1 font-display text-[22px] font-semibold leading-tight tracking-tight text-twilight-text">
                {text}
            </p>
            {sky}
        </div>
    );
}
