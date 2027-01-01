export const WALL_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
export const isWallTime = (value: unknown): value is string => typeof value === "string" && WALL_TIME.test(value);
const ZONE_SHAPE = /^[A-Za-z][A-Za-z0-9_+-]*(\/[A-Za-z0-9_+-]+)*$/;

export function isZone(value: unknown): value is string {
    if (typeof value !== "string" || !ZONE_SHAPE.test(value)) return false;
    try {
        new Intl.DateTimeFormat("en-US", { timeZone: value });
        return true;
    } catch {
        return false;
    }
}
