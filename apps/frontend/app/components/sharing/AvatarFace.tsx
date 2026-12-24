import { useState } from "react";
import { UserRound } from "lucide-react";
import type { ListPerson } from "@cadence/contracts/sharing";
import { pictureSrc } from "../../lib/env";

const SIZES = {
    16: "size-4 text-[11px] leading-none",
    18: "size-[18px] text-[11px] leading-none",
    24: "size-6 text-[11px]",
    32: "size-8 text-xs",
} as const;

export function AvatarFace({
    person,
    size,
    className = "",
}: {
    person: Pick<ListPerson, "name" | "image"> | undefined;
    size: keyof typeof SIZES;
    className?: string;
}) {
    const [failedImage, setFailedImage] = useState<string | null>(null);
    const face = `${SIZES[size]} shrink-0 overflow-hidden rounded-full bg-twilight-surface ring-1 ring-twilight-border ${className}`;
    if (person?.image && failedImage !== person.image) {
        return (
            <img
                src={pictureSrc(person.image)}
                alt=""
                referrerPolicy="no-referrer"
                onError={() => setFailedImage(person.image ?? null)}
                className={`${face} object-cover`}
            />
        );
    }
    const initial = person?.name?.trim().charAt(0).toUpperCase();
    return (
        <span className={`${face} inline-flex items-center justify-center font-medium text-twilight-text-soft`}>
            {initial || <UserRound className="size-[60%]" aria-hidden="true" />}
        </span>
    );
}

export type FaceSize = keyof typeof SIZES;
