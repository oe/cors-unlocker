# Wireflip brand assets

The approved mark has two rounded, opposing forms separated by a curved route.
Its palette is soft periwinkle **#6b80cc** and slate blue **#435d91**.
Use the two-color mark for product branding and store icons. The toolbar keeps both shapes on a transparent
background. Idle and paused tabs use grayscale, saved rules use the brand blues,
connecting uses amber, recording or temporary changes use green, and errors use
red. Native badges and localized tooltips describe the state.

![Approved mark](icons/256.png)

## Files

- [Vector mark](wireflip-mark.svg): two filled paths, transparent background,
  no fonts, external images, filters or gradients
- [PNG exports](icons/): transparent 16, 32, 48, 128, 256 and 512 px icons
- [Manifest](manifest.json): palette, provenance and deployment locations
- [Approved concept](source/approved-concept.png): selected logo and wordmark
- [Extracted mark](source/mark-cutout.png): standalone ImageGen extraction

The approved concept and extraction were produced with Codex ImageGen on
2026-10-13. The extracted silhouette was traced with `potrace@2.1.8`, removing
raster specks and preserving its two contours. The flat production colors use
the approved palette. The paths and view box in
[`brand-geometry.ts`](../../packages/browser-extension/src/common/brand-geometry.ts)
are the source of truth for both the product and toolbar icon exports.

## Regenerate

From the repository root after the usual dependency installation:

```bash
pnpm --filter browser-wireflip exec tsx ../../marketing/brand/export.mts
```

This uses the existing Playwright dependency and `CHROMIUM_PATH`, system
Chromium, or Playwright's installed Chromium. It generates the SVG and PNG
exports, extension icons, website mark and self-contained social image, then
updates the manifest. It adds no production dependency or extension permission.
Regenerate the toolbar palettes from the exported extension PNGs with
`uv run --with pillow python marketing/brand/export-toolbar.py`. Each palette
copies the original alpha channel, including every antialiased edge pixel.

To refresh the store gallery after exporting and rebuilding the extension,
follow the [Chrome Web Store workflow](../chrome-web-store/README.md).
