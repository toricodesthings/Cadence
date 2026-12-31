import { useEffect, useState } from "react";

export function useObjectUrl(blob: Blob | null | undefined): string | null {
    const [made, setMade] = useState<{ blob: Blob; url: string } | null>(null);

    useEffect(() => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        setMade({ blob, url });
        return () => URL.revokeObjectURL(url);
    }, [blob]);

    return made && made.blob === blob ? made.url : null;
}
