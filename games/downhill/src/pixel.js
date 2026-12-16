// Helpers for the pixel-art renderer: colours, hashing and a tiny 3x5 bitmap
// font. The mountain is drawn 240 x 304 art pixels and the canvas is scaled up
// with nearest-neighbour sampling, so every pixel stays square.
import { INK, makeCanvas, ctx2d, R, h3, hashStr, rgb, shade, ellipsePoints, textWidth, textImage, drawText, clamp, lerp, easeOut, dither } from '../../../arcade/lib/pixel.js'
export { INK, makeCanvas, ctx2d, R, h3, hashStr, rgb, shade, ellipsePoints, textWidth, textImage, drawText, clamp, lerp, easeOut, dither }

export { AW, AH } from './course.js'

// ---------- 3x5 font ----------

