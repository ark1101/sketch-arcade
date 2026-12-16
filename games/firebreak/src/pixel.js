// Helpers for the pixel-art renderer: the art grid, colours, hashing and a tiny
// 3x5 bitmap font. Each cell of the valley is 8 x 8 art pixels, and the canvas
// is scaled up with nearest-neighbour sampling, so every pixel stays square.
import { COLS, ROWS } from './land.js'
import { INK, makeCanvas, ctx2d, R, h3, hashStr, rgb, shade, ellipsePoints, textWidth, textImage, drawText, clamp, lerp, easeOut, dither } from '../../../arcade/lib/pixel.js'
export { INK, makeCanvas, ctx2d, R, h3, hashStr, rgb, shade, ellipsePoints, textWidth, textImage, drawText, clamp, lerp, easeOut, dither }

export const T = 8
export const AW = COLS * T
export const AH = ROWS * T

// ---------- 3x5 font ----------

