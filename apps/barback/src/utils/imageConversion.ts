import heic2any from 'heic2any'
import piexif from 'piexifjs'

// BOTTLE-05 / D-12: HEIC/HEIF photos (iPhone camera default) are converted
// client-side to JPEG before any network request is made — the server never
// receives a HEIC blob. EXIF orientation is corrected the same way, since
// canvas and Claude Vision both ignore orientation metadata and only see
// raw pixel data (06-RESEARCH.md Pitfall 1).
const ROTATION_DEGREES_BY_ORIENTATION: Record<number, number> = { 1: 0, 3: 180, 6: 90, 8: 270 }

export function rotationDegreesForOrientation(orientation: number): number {
  return ROTATION_DEGREES_BY_ORIENTATION[orientation] ?? 0
}

// Reads a Blob into a base64 string with the `data:...;base64,` prefix
// stripped — every caller in this module needs the bare base64 payload,
// never a data URL, so this is the single place that does the stripping.
function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const dataUrl = reader.result as string
      resolve(dataUrl.split(',')[1] ?? '')
    }
    reader.onerror = () => reject(reader.error ?? new Error('FileReader failed to read blob'))
    reader.readAsDataURL(blob)
  })
}

// Rotates a base64 JPEG by `degrees` (90/180/270) via canvas transform and
// re-encodes it, returning a fresh base64 string (no `data:` prefix).
//
// Never rejects: any internal failure (image failing to load, no 2D canvas
// context, canvas failing to encode, or the re-encoded blob failing to read
// back to base64) degrades to resolving with the original unrotated base64
// instead, logged via console.error for diagnosis. This mirrors the EXIF-read
// step's "never crash the flow" contract in convertAndRotatePhoto below —
// without it, a rare canvas failure would reject convertAndRotatePhoto's
// promise before IngredientsTab.tsx's handleUsePhoto ever calls
// recognizeBottle.mutateAsync(), so the loading spinner never renders and the
// UI jumps straight to the "couldn't recognize this bottle" fallback with no
// request ever sent.
function rotateBase64Jpeg(base64: string, degrees: number): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image()

    img.onload = () => {
      const canvas = document.createElement('canvas')
      const swapDimensions = degrees === 90 || degrees === 270
      canvas.width = swapDimensions ? img.naturalHeight : img.naturalWidth
      canvas.height = swapDimensions ? img.naturalWidth : img.naturalHeight

      const ctx = canvas.getContext('2d')
      if (!ctx) {
        console.error('rotateBase64Jpeg: canvas 2D context unavailable, degrading to unrotated photo', { degrees })
        resolve(base64)
        return
      }

      ctx.translate(canvas.width / 2, canvas.height / 2)
      ctx.rotate((degrees * Math.PI) / 180)
      ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2)

      canvas.toBlob(
        (rotatedBlob) => {
          if (!rotatedBlob) {
            console.error('rotateBase64Jpeg: canvas failed to encode rotated image, degrading to unrotated photo', {
              degrees,
            })
            resolve(base64)
            return
          }
          blobToBase64(rotatedBlob).then(resolve, (err) => {
            console.error('rotateBase64Jpeg: failed to re-encode rotated blob to base64, degrading to unrotated photo', {
              degrees,
              err,
            })
            resolve(base64)
          })
        },
        'image/jpeg',
        0.8,
      )
    }

    img.onerror = () => {
      console.error('rotateBase64Jpeg: failed to load image for rotation, degrading to unrotated photo', { degrees })
      resolve(base64)
    }
    img.src = `data:image/jpeg;base64,${base64}`
  })
}

/**
 * Converts a picked photo (HEIC/HEIF or already JPEG/PNG) into an upright
 * base64 JPEG string, ready to POST to /api/bottles/recognize. Never throws
 * for malformed/missing EXIF data — orientation defaults to 1 (no rotation)
 * so a bad photo degrades to "unrotated" rather than crashing the flow
 * (06-RESEARCH.md T-06-05).
 *
 * Returned string never carries a `data:` prefix.
 */
export async function convertAndRotatePhoto(file: File): Promise<string> {
  let jpegBlob: Blob = file

  if (file.type === 'image/heic' || file.type === 'image/heif') {
    const converted = await heic2any({ blob: file, toType: 'image/jpeg', quality: 0.8 })
    jpegBlob = Array.isArray(converted) ? converted[0] : converted
  }

  const base64 = await blobToBase64(jpegBlob)

  let orientation = 1
  try {
    const exif = piexif.load(base64) as Record<string, Record<number, number[]> | undefined>
    orientation = exif['0th']?.[piexif.ImageIFD.Orientation]?.[0] ?? 1
  } catch {
    // No EXIF data (or unparsable) — treat as orientation 1, never crash.
    orientation = 1
  }

  const degrees = rotationDegreesForOrientation(orientation)
  if (degrees === 0) {
    return base64
  }

  return rotateBase64Jpeg(base64, degrees)
}
