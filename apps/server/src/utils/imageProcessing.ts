import sharp from 'sharp'

// The owner now always captures their own photo (scan flow, or retaking a
// photo from edit mode) — this module used to fetch a web-search-discovered
// product photo URL server-side (with SSRF mitigations: private-IP
// blocking, DNS-rebinding checks, redirect revalidation, an og:image page
// fallback). That entire fetch path is gone; every photo this module
// processes now arrives as a buffer the owner uploaded, never a URL this
// server dereferences itself.
export const PRODUCT_PHOTO_MAX_OUTPUT_BYTES = 500_000
export const PRODUCT_PHOTO_JPEG_QUALITY = 85
// Every stored photo is normalized to the same square canvas regardless of
// the source image's size/aspect ratio, so the thumbnail (IngredientRow) and
// detail view (IngredientDetailView) are always working from consistent
// source material — resized with `fit: 'contain'` (preserves aspect ratio,
// never distorts) onto a black-padded PRODUCT_PHOTO_MAX_DIMENSION_PX square.
export const PRODUCT_PHOTO_MAX_DIMENSION_PX = 1024

// Fractional (0-1) crop region around the product/bottle within the photo,
// as detected by an AI vision call the caller supplies — this module has no
// Anthropic dependency of its own (bottles.ts owns that), so the detection
// step is injected as a callback rather than called directly here.
export interface ProductPhotoBoundingBox {
  left: number
  top: number
  width: number
  height: number
}

export interface ProcessProductPhotoOptions {
  detectBoundingBox?: (imageBuffer: Buffer) => Promise<ProductPhotoBoundingBox | undefined>
}

const clampFraction = (n: number): number => Math.min(1, Math.max(0, n))

// Never catches its own errors internally — the caller (bottles.ts) decides
// whether to degrade or hard-fail, mirroring imageConversion.ts's "throws,
// caller degrades" split (08-PATTERNS.md).
export async function processProductPhoto(
  imageBuffer: Buffer,
  options: ProcessProductPhotoOptions = {},
): Promise<Buffer> {
  const { detectBoundingBox } = options

  let pipeline = sharp(imageBuffer)

  // Rather than a plain resize, an AI pass detects the bottle's bounding box
  // in the raw photo so the crop keeps the product filling as much of the
  // frame as possible (best-effort — a detection failure or "no box" result
  // just skips the crop and falls through to the plain resize+pad below,
  // never blocks the photo).
  if (detectBoundingBox) {
    const boundingBox = await detectBoundingBox(imageBuffer)
    if (boundingBox) {
      const metadata = await sharp(imageBuffer).metadata()
      const { width, height } = metadata
      if (width && height) {
        const left = Math.round(clampFraction(boundingBox.left) * width)
        const top = Math.round(clampFraction(boundingBox.top) * height)
        const cropWidth = Math.min(
          Math.round(clampFraction(boundingBox.width) * width),
          width - left,
        )
        const cropHeight = Math.min(
          Math.round(clampFraction(boundingBox.height) * height),
          height - top,
        )
        if (cropWidth > 0 && cropHeight > 0) {
          pipeline = pipeline.extract({ left, top, width: cropWidth, height: cropHeight })
        }
      }
    }
  }

  // D-05: normalize + recompress before this ever leaves the server. An
  // earlier version of this blurred the whole image (not just the
  // background), which just made every stored photo look smeared — dropped
  // in favor of a crop (above, when detected) + aspect-preserving resize
  // onto a fixed black-padded canvas, so every stored photo is the same
  // shape for the thumbnail and detail view regardless of source aspect
  // ratio, without ever stretching or forcing a lossy crop.
  const processed = await pipeline
    .resize({
      width: PRODUCT_PHOTO_MAX_DIMENSION_PX,
      height: PRODUCT_PHOTO_MAX_DIMENSION_PX,
      fit: 'contain',
      background: { r: 0, g: 0, b: 0 },
    })
    .jpeg({ quality: PRODUCT_PHOTO_JPEG_QUALITY, progressive: true })
    .toBuffer()

  if (processed.length > PRODUCT_PHOTO_MAX_OUTPUT_BYTES) {
    throw new Error('Product photo processing rejected: output exceeds max size')
  }

  return processed
}
