export const AVATAR_CACHE_CONTROL = "public, max-age=31536000, immutable";

export function avatarPrefix(userId: string): string {
    return `avatars/${userId}/`;
}

export function avatarObjectKey(userId: string, id: string): string {
    return `${avatarPrefix(userId)}${id}.webp`;
}

export function avatarUrl(userId: string, id: string): string {
    return `/api/v1/avatars/${userId}/${id}`;
}
