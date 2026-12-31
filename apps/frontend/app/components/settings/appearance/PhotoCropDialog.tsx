import { useOnChange } from "../../../hooks/core/use-on-change";
import { useEffect, useRef, useState } from "react";
import { BusyOverlay } from "../../shared/BusyOverlay";
import Cropper, { type Area, type MediaSize, type Point, type Size } from "react-easy-crop";
import { LoaderCircle, Move, ZoomIn } from "lucide-react";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "../../primitives/Dialog";
import { Button } from "../../primitives/Button";
import { cropImage, loadCropSource, releaseCropSource, type CropSource } from "../../../lib/utils/image";
import { AVATAR_LIMITS } from "@cadence/contracts/settings";
import { RangeSlider } from "./RangeSlider";

const KINDS = {
    background: {
        aspect: 16 / 9,
        stage: "aspect-[16/9]",
        cropShape: "rect",
        title: "Position your background",
        confirm: "Set background",
        alt: "Preview of your background crop",
        hint: "Drag or use the position sliders. Tall screens may crop the sides further.",
        crop: (source: CropSource, area: Area) => cropImage(source, area),
    },
    picture: {
        aspect: 1,
        stage: "aspect-square sm:mx-auto sm:max-w-sm",
        cropShape: "round",
        title: "Your picture in Cadence",
        confirm: "Apply",
        alt: "Preview of your picture crop",
        hint: "Drag or use the position sliders. Only Cadence shows this picture.",
        crop: (source: CropSource, area: Area) => cropImage(source, area, AVATAR_LIMITS.size, 0.82),
    },
} as const;
const MIN_ZOOM = 1;
const MAX_ZOOM = 4;
const CROP_AREA = { border: "1px solid var(--color-moonlit-soft)", boxShadow: "none", color: "transparent" } as const;
const CROP_AREA_CLASS = "before:!border-on-photo/15 after:!border-on-photo/15 opacity-40";

interface PhotoCropDialogProps {
    kind?: keyof typeof KINDS;
    file: File | null;
    isUploading: boolean;
    onCancel: () => void;
    onConfirm: (cropped: File) => Promise<void>;
}

function StageNotice({ failed }: { failed: boolean }) {
    return (
        <div className="absolute inset-0 flex items-center justify-center text-[12px] text-twilight-text-muted">
            {failed ? (
                "Cadence couldn't read that image."
            ) : (
                <span className="flex items-center gap-2">
                    <LoaderCircle size={14} className="animate-spin" aria-hidden="true" />
                    Opening your photo…
                </span>
            )}
        </div>
    );
}

export function PhotoCropDialog({ kind = "background", file, isUploading, onCancel, onConfirm }: PhotoCropDialogProps) {
    const copy = KINDS[kind];
    const [source, setSource] = useState<CropSource | null>(null);
    const [failed, setFailed] = useState(false);
    const [crop, setCrop] = useState<Point>({ x: 0, y: 0 });
    const [zoom, setZoom] = useState(MIN_ZOOM);
    const [area, setArea] = useState<Area | null>(null);
    const [cropSize, setCropSize] = useState<Size | null>(null);
    const [media, setMedia] = useState<MediaSize | null>(null);
    const [cropping, setCropping] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const confirming = useRef(false);
    const busy = cropping || isUploading;
    const locked = !source || busy;

    useOnChange(file, () => {
        setSource(null);
        setFailed(false);
        setZoom(MIN_ZOOM);
        setCrop({ x: 0, y: 0 });
        setArea(null);
        setMedia(null);
        setError(null);
    });

    useEffect(() => {
        if (!file) return;
        let active = true;
        let loaded: CropSource | null = null;

        loadCropSource(file)
            .then((next) => {
                loaded = next;
                if (active) setSource(next);
                else releaseCropSource(next);
            })
            .catch(() => {
                if (active) setFailed(true);
            });

        return () => {
            active = false;
            if (loaded) releaseCropSource(loaded);
        };
    }, [file]);

    const handleConfirm = async () => {
        if (!source || !area || busy || confirming.current) return;
        confirming.current = true;
        setError(null);
        setCropping(true);
        try {
            await onConfirm(await copy.crop(source, area));
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : "Couldn't save that photo. Please try again.");
        } finally {
            confirming.current = false;
            setCropping(false);
        }
    };

    const extentOf = (axis: "x" | "y") =>
        media && cropSize
            ? Math.max(
                  0,
                  (axis === "x" ? media.width * zoom - cropSize.width : media.height * zoom - cropSize.height) / 2,
              )
            : 0;

    return (
        <Dialog open={file !== null} onOpenChange={(open) => !open && !busy && onCancel()}>
            <DialogContent size="xl" className="flex flex-col [&>*]:shrink-0" hideCloseButton={busy}>
                <DialogHeader className="pr-6">
                    <DialogTitle>{copy.title}</DialogTitle>
                    <DialogDescription>
                        Drag to move, zoom to frame it. Nothing is uploaded until you confirm.
                    </DialogDescription>
                </DialogHeader>

                <div
                    data-sheet-no-drag
                    className={`relative ${copy.stage} w-full touch-none select-none overflow-hidden rounded-2xl bg-twilight-deep ring-1 ring-on-photo/10`}
                >
                    {source ? (
                        <Cropper
                            image={source.url}
                            aspect={copy.aspect}
                            cropShape={copy.cropShape}
                            objectFit="cover"
                            crop={crop}
                            zoom={zoom}
                            minZoom={MIN_ZOOM}
                            maxZoom={MAX_ZOOM}
                            onCropChange={setCrop}
                            onZoomChange={setZoom}
                            onCropComplete={(_, pixels) => setArea(pixels)}
                            onCropSizeChange={setCropSize}
                            onMediaLoaded={setMedia}
                            showGrid
                            mediaProps={{ alt: copy.alt, draggable: false }}
                            style={{ cropAreaStyle: CROP_AREA }}
                            classes={{ cropAreaClassName: CROP_AREA_CLASS }}
                        />
                    ) : (
                        <StageNotice failed={failed} />
                    )}

                    {busy && <BusyOverlay label={isUploading ? "Uploading…" : "Preparing your photo…"} />}
                </div>

                <fieldset disabled={locked} className="flex min-w-0 flex-col gap-3">
                    <div className="flex items-center gap-3">
                        <ZoomIn size={14} className="shrink-0 text-twilight-text-muted" aria-hidden="true" />
                        <RangeSlider
                            className="flex-1"
                            label="Zoom"
                            value={Math.round(zoom * 100)}
                            min={MIN_ZOOM * 100}
                            max={MAX_ZOOM * 100}
                            onChange={(value) => setZoom(value / 100)}
                        />
                    </div>
                    {source &&
                        (["x", "y"] as const).map((axis) => {
                            const extent = extentOf(axis);
                            if (extent < 1) return null;
                            return (
                                <RangeSlider
                                    key={axis}
                                    label={axis === "x" ? "Horizontal position" : "Vertical position"}
                                    value={Math.round((crop[axis] / extent) * 100)}
                                    min={-100}
                                    max={100}
                                    onChange={(value) => setCrop({ ...crop, [axis]: (value / 100) * extent })}
                                />
                            );
                        })}
                </fieldset>
                {error && (
                    <p role="alert" className="text-sm text-twilight-text">
                        {error}
                    </p>
                )}

                <p className="flex items-center gap-1.5 text-[11px] text-twilight-text-muted">
                    <Move size={11} aria-hidden="true" />
                    {copy.hint}
                </p>

                <DialogFooter className="gap-2">
                    <Button type="button" variant="secondary" onClick={onCancel} disabled={busy}>
                        Cancel
                    </Button>
                    <Button type="button" onClick={() => void handleConfirm()} disabled={locked || !area}>
                        {copy.confirm}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
