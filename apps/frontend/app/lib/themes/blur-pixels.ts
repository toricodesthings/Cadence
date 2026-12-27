const MAX_BLUR_PX = 40;

export const blurPixels = (blur: number) => Math.round((Math.min(100, Math.max(0, blur)) / 100) * MAX_BLUR_PX);
