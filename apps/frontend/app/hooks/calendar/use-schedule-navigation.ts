import { useOnChange } from "../core/use-on-change";
import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { addDays, isLocalDate, type LocalDate, isoMonthStart } from "@cadence/domain/time";
import type { CalendarViewMode } from "../../components/calendar/ScheduleHeader";
import { today, useToday } from "../../lib/utils/user-zone";
import { addMonthsToDay, addYearsToDay, parseYMD } from "../../lib/utils/calendar/calendar-math";
import { isCalendarViewModeValue } from "../../lib/utils/calendar/schedule-model";
import { useDeviceValue } from "../ui/use-device-flag";

function isAwayFromToday(viewMode: CalendarViewMode, currentDate: LocalDate, todayIso: LocalDate) {
    const viewed = parseYMD(currentDate);
    const now = parseYMD(todayIso);
    if (viewMode === "year") return viewed.y !== now.y;
    if (viewMode === "month") return viewed.y !== now.y || viewed.m !== now.m;
    return currentDate !== todayIso;
}

export function useScheduleNavigation({ isPhone, isDesktop }: { isPhone: boolean; isDesktop: boolean }) {
    const [searchParams] = useSearchParams();
    const todayIso = useToday();
    const deviceClass = isPhone ? "phone" : isDesktop ? "desktop" : "tablet";
    const defaultView: CalendarViewMode = isPhone ? "day" : isDesktop ? "month" : "week";
    const [stored, store] = useDeviceValue(`cadence-schedule-view-${deviceClass}`);
    const [linkedView, setLinkedView] = useState(() => {
        const queryView = searchParams.get("view");
        return isCalendarViewModeValue(queryView) ? queryView : null;
    });
    const storedViewMode: CalendarViewMode = linkedView ?? (isCalendarViewModeValue(stored) ? stored : defaultView);
    const viewMode: CalendarViewMode = isPhone && storedViewMode === "week" ? "day" : storedViewMode;
    const isPhoneDay = isPhone && viewMode === "day";
    const setViewMode = useCallback(
        (mode: CalendarViewMode) => {
            setLinkedView(null);
            store(mode);
        },
        [store],
    );

    const [currentDate, setCurrentDate] = useState<LocalDate>(() => {
        const queryDate = searchParams.get("date");
        return isLocalDate(queryDate) ? queryDate : todayIso;
    });
    const [direction, setDirection] = useState(0);
    const [zoom, setZoom] = useState(0);
    const queryView = searchParams.get("view");
    useOnChange(searchParams, () => {
        const queryDate = searchParams.get("date");
        if (isLocalDate(queryDate)) setCurrentDate(queryDate);
        if (isCalendarViewModeValue(queryView)) setLinkedView(queryView);
    });

    useEffect(() => {
        if (isCalendarViewModeValue(queryView)) store(queryView);
    }, [queryView, searchParams, store]);

    const handleNavigate = useCallback(
        (delta: number) => {
            setZoom(0);
            setDirection(delta);
            setCurrentDate((prev) => {
                switch (viewMode) {
                    case "day":
                        return addDays(prev, delta);
                    case "week":
                        return addDays(prev, delta * 7);
                    case "month":
                        return addMonthsToDay(prev, delta);
                    case "year":
                        return addYearsToDay(prev, delta);
                }
            });
        },
        [viewMode],
    );

    const handleToday = useCallback(() => {
        setZoom(0);
        const todayStr = today();
        setDirection(todayStr > currentDate ? 1 : -1);
        setCurrentDate(todayStr);
    }, [currentDate]);

    const handleSelectDate = useCallback(
        (day: LocalDate) => {
            setCurrentDate(day);
            setViewMode("day");
        },
        [setViewMode],
    );

    const handleViewMode = useCallback(
        (mode: CalendarViewMode) => {
            const depth: Record<CalendarViewMode, number> = { day: 0, week: 1, month: 2, year: 3 };
            setZoom(isPhone ? Math.sign(depth[viewMode] - depth[mode]) : 0);
            setDirection(0);
            setViewMode(mode);
        },
        [setViewMode, isPhone, viewMode],
    );

    const openDay = useCallback(
        (iso: LocalDate) => {
            setCurrentDate(iso);
            handleViewMode("day");
        },
        [handleViewMode],
    );

    const handleYearSelectMonth = useCallback(
        (m: number) => {
            setCurrentDate(isoMonthStart(parseYMD(currentDate).y, m));
            setViewMode("month");
        },
        [currentDate, setViewMode],
    );

    const viewed = parseYMD(currentDate);
    const isOffToday = isAwayFromToday(viewMode, currentDate, todayIso);
    const selectStripDay = (day: LocalDate) => {
        setZoom(0);
        setDirection(day > currentDate ? 1 : -1);
        setCurrentDate(day);
    };
    const shiftStripWeek = (delta: number) => {
        setZoom(0);
        setDirection(delta);
        setCurrentDate((prev) => addDays(prev, delta * 7));
    };
    const selectViewShortcut = useCallback(
        (mode: CalendarViewMode) => {
            setDirection(0);
            setViewMode(mode);
        },
        [setViewMode],
    );
    return {
        currentDate,
        setCurrentDate,
        todayIso,
        viewMode,
        isPhoneDay,
        direction,
        zoom,
        isOffToday,
        year: viewed.y,
        month: viewed.m,
        handleNavigate,
        handleToday,
        handleSelectDate,
        handleViewMode,
        openDay,
        handleYearSelectMonth,
        selectStripDay,
        shiftStripWeek,
        selectViewShortcut,
    };
}
export type ScheduleNavigation = ReturnType<typeof useScheduleNavigation>;
