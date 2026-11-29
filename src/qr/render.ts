import QRCode from 'qrcode'

export type ECLevel = 'L' | 'M' | 'Q' | 'H'
export type Weight = 400 | 700 | 900
export type PlateShape = 'circle' | 'rounded' | 'square'
export type CenterMode = 'none' | 'logo' | 'text'

export interface TextOpts {
  text: string
  font: string
  weight: Weight
  color: string
}

export interface LabelOpts extends TextOpts {
  /** Font size as % of the QR width. */
  size: number
}

export interface Design {
  content: string
  ecLevel: ECLevel
  /** Quiet zone, in modules. */
  margin: number
  /** Minimum QR version (1–40). Higher = more, smaller modules. 0 = automatic. */
  minVersion: number
  fgColor: string
  bgColor: string
  transparentBg: boolean
  eyes: { custom: boolean; frameColor: string; innerColor: string }
  /** Text "painted" into the module pattern with its own color. */
  mask: TextOpts & {
    enabled: boolean
    /** Text width as a fraction of the QR width (0.3 – 1). */
    scale: number
    /** Vertical offset as a fraction of the QR width (-0.4 – 0.4). */
    offsetY: number
    /** Also tint the light modules inside the text. */
    tint: boolean
    tintColor: string
  }
  center: TextOpts & {
    mode: CenterMode
    logo: HTMLImageElement | null
    /** Plate size as a fraction of the QR width. */
    size: number
    plate: boolean
    plateColor: string
    plateShape: PlateShape
  }
  top: LabelOpts
  bottom: LabelOpts
}

export const defaultDesign: Design = {
  content: 'https://github.com/ehud99/qr-design',
  ecLevel: 'H',
  margin: 3,
  minVersion: 0,
  fgColor: '#1f2937',
  bgColor: '#ffffff',
  transparentBg: false,
  eyes: { custom: false, frameColor: '#16a34a', innerColor: '#2563eb' },
  mask: {
    enabled: false,
    text: 'TEXTO',
    font: 'Montserrat',
    weight: 900,
    color: '#16a34a',
    scale: 0.85,
    offsetY: 0,
    tint: false,
    tintColor: '#dcfce7',
  },
  center: {
    mode: 'none',
    logo: null,
    size: 0.22,
    plate: true,
    plateColor: '#ffffff',
    plateShape: 'circle',
    text: 'LOGO',
    font: 'Poppins',
    weight: 900,
    color: '#dc2626',
  },
  top: { text: '', font: 'Poppins', weight: 700, color: '#1f2937', size: 8 },
  bottom: { text: '', font: 'Poppins', weight: 700, color: '#1f2937', size: 7 },
}

export function fontCss(o: { font: string; weight: number }, px: number) {
  return `${o.weight} ${px}px "${o.font}", sans-serif`
}

const LINE_HEIGHT = 1.1
const MASK_THRESHOLD = 0.45

function splitLines(text: string) {
  return text.split('\n').map((l) => l.trim()).filter(Boolean)
}

/** Largest font size (px) that fits all lines inside maxW × maxH. */
function fitFontSize(
  ctx: CanvasRenderingContext2D,
  lines: string[],
  o: TextOpts,
  maxW: number,
  maxH: number,
) {
  ctx.font = fontCss(o, 100)
  const widest = Math.max(...lines.map((l) => ctx.measureText(l).width), 1)
  return Math.min((100 * maxW) / widest, maxH / (lines.length * LINE_HEIGHT))
}

function drawLines(
  ctx: CanvasRenderingContext2D,
  lines: string[],
  o: TextOpts,
  fontPx: number,
  cx: number,
  cy: number,
) {
  ctx.font = fontCss(o, fontPx)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const step = fontPx * LINE_HEIGHT
  const startY = cy - ((lines.length - 1) * step) / 2
  lines.forEach((l, i) => ctx.fillText(l, cx, startY + i * step))
}

/** Which part of a finder pattern ("eye") a module belongs to, if any. */
function eyePart(r: number, c: number, n: number): 'frame' | 'inner' | null {
  const corners = [
    [0, 0],
    [0, n - 7],
    [n - 7, 0],
  ]
  for (const [er, ec] of corners) {
    const dr = r - er
    const dc = c - ec
    if (dr >= 0 && dr < 7 && dc >= 0 && dc < 7) {
      return dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4 ? 'inner' : 'frame'
    }
  }
  return null
}

/** Fraction (0–1) of each module covered by the mask text. */
function computeMaskCoverage(n: number, m: Design['mask']): Float32Array | null {
  const lines = splitLines(m.text)
  if (!lines.length) return null
  const P = 10
  const W = n * P
  const c = document.createElement('canvas')
  c.width = c.height = W
  const ctx = c.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null
  const fs = fitFontSize(ctx, lines, m, W * m.scale, W * m.scale)
  ctx.fillStyle = '#000'
  drawLines(ctx, lines, m, fs, W / 2, W / 2 + m.offsetY * W)
  const px = ctx.getImageData(0, 0, W, W).data
  const cov = new Float32Array(n * n)
  for (let r = 0; r < n; r++) {
    for (let col = 0; col < n; col++) {
      let sum = 0
      for (let y = r * P; y < (r + 1) * P; y++) {
        for (let x = col * P; x < (col + 1) * P; x++) sum += px[(y * W + x) * 4 + 3]
      }
      cov[r * n + col] = sum / (P * P * 255)
    }
  }
  return cov
}

function shapePath(ctx: CanvasRenderingContext2D, shape: PlateShape, x: number, y: number, s: number) {
  ctx.beginPath()
  if (shape === 'circle') ctx.arc(x + s / 2, y + s / 2, s / 2, 0, Math.PI * 2)
  else if (shape === 'rounded') ctx.roundRect(x, y, s, s, s * 0.2)
  else ctx.rect(x, y, s, s)
}

function labelHeight(l: LabelOpts, size: number) {
  const lines = splitLines(l.text)
  if (!lines.length) return 0
  return ((size * l.size) / 100) * LINE_HEIGHT * lines.length + size * 0.03
}

function drawLabel(ctx: CanvasRenderingContext2D, l: LabelOpts, size: number, y: number, h: number) {
  const lines = splitLines(l.text)
  if (!lines.length) return
  const target = (size * l.size) / 100
  // Shrink if the text would overflow horizontally.
  const fs = Math.min(target, fitFontSize(ctx, lines, l, size * 0.92, Infinity))
  ctx.fillStyle = l.color
  drawLines(ctx, lines, l, fs, size / 2, y + h / 2)
}

export interface RenderResult {
  error?: string
  /** QR version actually used (1–40). */
  version?: number
}

/**
 * Draws the designed QR on `canvas`. `size` is the QR width in pixels;
 * labels add height above/below.
 */
export function renderQR(
  canvas: HTMLCanvasElement,
  d: Design,
  size: number,
  opts: { opaque?: boolean } = {},
): RenderResult {
  const ctx = canvas.getContext('2d')
  if (!ctx) return { error: 'El navegador no soporta canvas.' }

  let qr: QRCode.QRCode
  try {
    qr = QRCode.create(d.content || ' ', { errorCorrectionLevel: d.ecLevel })
    if (d.minVersion > qr.version) {
      qr = QRCode.create(d.content || ' ', { errorCorrectionLevel: d.ecLevel, version: d.minVersion })
    }
  } catch {
    canvas.width = canvas.height = size
    ctx.clearRect(0, 0, size, size)
    return { error: 'El contenido es demasiado largo para un QR con este nivel de corrección.' }
  }

  const n = qr.modules.size
  const data = qr.modules.data
  const cell = size / (n + d.margin * 2)
  const topH = labelHeight(d.top, size)
  const bottomH = labelHeight(d.bottom, size)

  canvas.width = size
  canvas.height = Math.round(size + topH + bottomH)
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  if (!d.transparentBg || opts.opaque) {
    ctx.fillStyle = d.transparentBg ? '#ffffff' : d.bgColor
    ctx.fillRect(0, 0, canvas.width, canvas.height)
  }

  const qx = d.margin * cell
  const qy = topH + d.margin * cell
  const qrW = n * cell
  const ex = (i: number) => Math.round(qx + i * cell)
  const ey = (i: number) => Math.round(qy + i * cell)

  // Center plate (logo or text) and the modules it clears.
  const c = d.center
  const hasCenter =
    (c.mode === 'logo' && c.logo !== null) || (c.mode === 'text' && splitLines(c.text).length > 0)
  const plate = c.size * qrW
  const px0 = qx + (qrW - plate) / 2
  const py0 = qy + (qrW - plate) / 2
  const pcx = px0 + plate / 2
  const pcy = py0 + plate / 2
  const clearance = cell * 0.5
  const isCleared = (r: number, col: number) => {
    if (!hasCenter) return false
    const x0 = qx + col * cell
    const y0 = qy + r * cell
    if (c.plateShape === 'circle') {
      const nx = Math.max(x0, Math.min(pcx, x0 + cell))
      const ny = Math.max(y0, Math.min(pcy, y0 + cell))
      return Math.hypot(nx - pcx, ny - pcy) < plate / 2 + clearance
    }
    return (
      x0 + cell > px0 - clearance &&
      x0 < px0 + plate + clearance &&
      y0 + cell > py0 - clearance &&
      y0 < py0 + plate + clearance
    )
  }

  const coverage = d.mask.enabled ? computeMaskCoverage(n, d.mask) : null
  const inMask = (i: number) => coverage !== null && coverage[i] >= MASK_THRESHOLD

  for (let r = 0; r < n; r++) {
    for (let col = 0; col < n; col++) {
      const i = r * n + col
      if (isCleared(r, col)) continue
      const eye = d.eyes.custom ? eyePart(r, col, n) : null
      let color: string | null = null
      if (data[i]) {
        if (eye) color = eye === 'inner' ? d.eyes.innerColor : d.eyes.frameColor
        else color = inMask(i) ? d.mask.color : d.fgColor
      } else if (!eye && inMask(i) && d.mask.tint) {
        color = d.mask.tintColor
      }
      if (!color) continue
      ctx.fillStyle = color
      ctx.fillRect(ex(col), ey(r), ex(col + 1) - ex(col), ey(r + 1) - ey(r))
    }
  }

  if (hasCenter) {
    if (c.plate) {
      ctx.fillStyle = c.plateColor
      shapePath(ctx, c.plateShape, px0, py0, plate)
      ctx.fill()
    }
    // Usable square inside the plate.
    const inner = c.plate ? plate * (c.plateShape === 'circle' ? 0.68 : 0.82) : plate
    const ix = pcx - inner / 2
    const iy = pcy - inner / 2
    if (c.mode === 'logo' && c.logo) {
      const img = c.logo
      const ratio = Math.min(inner / img.naturalWidth, inner / img.naturalHeight)
      const w = img.naturalWidth * ratio
      const h = img.naturalHeight * ratio
      ctx.save()
      if (c.plate) {
        shapePath(ctx, c.plateShape, px0, py0, plate)
        ctx.clip()
      }
      ctx.drawImage(img, ix + (inner - w) / 2, iy + (inner - h) / 2, w, h)
      ctx.restore()
    } else {
      const lines = splitLines(c.text)
      const fs = fitFontSize(ctx, lines, c, inner, inner * 0.7)
      ctx.fillStyle = c.color
      drawLines(ctx, lines, c, fs, pcx, pcy)
    }
  }

  drawLabel(ctx, d.top, size, 0, topH)
  drawLabel(ctx, d.bottom, size, topH + size, bottomH)

  return { version: qr.version }
}
