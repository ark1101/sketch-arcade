// Helpers for the pixel-art renderer: colours, stable noise, dither and the
// 3x5 bitmap font. The town is drawn 240 x 304 art pixels and the canvas is
// scaled up with nearest-neighbour sampling, so every pixel stays square.
import { INK, makeCanvas, ctx2d, R, h3, hashStr, rgb, shade, ellipsePoints, textWidth, textImage, drawText, clamp, lerp, easeOut, dither } from '../../../arcade/lib/pixel.js'
export { INK, makeCanvas, ctx2d, R, h3, hashStr, rgb, shade, ellipsePoints, textWidth, textImage, drawText, clamp, lerp, easeOut, dither }

export const P = (g, x, y, color) => R(g, x, y, 1, 1, color)
export { AW, AH } from './town.js'
