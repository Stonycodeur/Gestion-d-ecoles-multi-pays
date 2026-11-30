/** 3D / AR / 360° assets (spec 6.21): validation of what a school may attach, and the choice of viewer from device capabilities. Pure functions. */
export declare const XR_KINDS: readonly ['model_3d', 'panorama_360'];
export type XrKind = (typeof XR_KINDS)[number];
export declare const XR_FORMATS: Record<XrKind, string[]>;
export declare const XR_MAX_BYTES: Record<XrKind, number>;
export interface XrAssetInput {
    title?: unknown;
    kind?: unknown;
    format?: unknown;
    url?: unknown;
    ios_url?: unknown;
    size_bytes?: unknown;
    alt_text?: unknown;
}
/** Returns the list of problems (empty = valid). Accessibility: a text alternative is mandatory. USDZ is only accepted as the iOS companion of a glTF model. */
export declare function validateXrAsset(a: XrAssetInput): string[];
export interface DeviceCaps {
    webxrAr?: boolean;
    webxrVr?: boolean;
    webgl?: boolean;
    reducedMotion?: boolean;
}
export type ViewerMode = 'ar' | 'vr' | 'orbit_3d' | 'panorama_drag' | 'image_only';
/** Best viewer the device can run, always ending in a mode that needs nothing but a canvas (or a plain image). */
export declare function viewerMode(kind: XrKind, c: DeviceCaps): ViewerMode;
