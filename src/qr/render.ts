import QRCode from 'qrcode'

export type ECLevel = 'L' | 'M' | 'Q' | 'H'
export type Weight = 400 | 700 | 900
/** 'none' = no geometric plate: plate and border follow the logo's own contour. */
export type PlateShape = 'none' | 'circle' | 'rounded' | 'square'
export type BadgeMode = 'logo' | 'text'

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

export interface Badge extends TextOpts {
  id: number
  mode: BadgeMode
  logo: HTMLImageElement | null
  /** Plate size as a fraction of the QR width. */
  size: number
  /** Plate center, as fractions of the QR width (0 = left/top, 1 = right/bottom). */
  x: number
  y: number
  plate: boolean
  plateColor: string
  plateShape: PlateShape
  /** Border width as a fraction of the plate size (0 = none). */
  border: number
  borderColor: string
}

export function newBadge(id: number, p: Partial<Badge> = {}): Badge {
  return {
    id,
    mode: 'logo',
    logo: null,
    size: 0.22,
    x: 0.5,
    y: 0.5,
    plate: true,
    plateColor: '#ffffff',
    plateShape: 'circle',
    border: 0,
    borderColor: '#a78bfa',
    text: 'LOGO',
    font: 'Poppins',
    weight: 900,
    color: '#dc2626',
    ...p,
  }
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
  /** Logos / text plates placed over the QR (drawn in order). */
  badges: Badge[]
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
  badges: [],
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

/** The logo (or text) alone, contain-fit into s×s, centered in a W×W canvas. */
function silhouette(b: Badge, s: number, W: number): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = c.height = W
  const ctx = c.getContext('2d')
  if (!ctx) return c
  if (b.mode === 'logo' && b.logo) {
    const img = b.logo
    const ratio = Math.min(s / img.naturalWidth, s / img.naturalHeight)
    const w = img.naturalWidth * ratio
    const h = img.naturalHeight * ratio
    ctx.drawImage(img, (W - w) / 2, (W - h) / 2, w, h)
  } else {
    const lines = splitLines(b.text)
    const fs = fitFontSize(ctx, lines, b, s, s * 0.7)
    ctx.fillStyle = b.color
    drawLines(ctx, lines, b, fs, W / 2, W / 2)
  }
  return c
}

/** Grows the opaque area of `src` by `r` px and paints it in a flat color. */
function dilate(src: HTMLCanvasElement, r: number, color: string): HTMLCanvasElement {
  const out = document.createElement('canvas')
  out.width = out.height = src.width
  const ctx = out.getContext('2d')
  if (!ctx) return out
  if (r > 0) {
    const steps = Math.max(16, Math.ceil(r * 1.5))
    for (const rr of [r, r * 0.66, r * 0.33]) {
      for (let k = 0; k < steps; k++) {
        const a = (k / steps) * Math.PI * 2
        ctx.drawImage(src, Math.cos(a) * rr, Math.sin(a) * rr)
      }
    }
  }
  ctx.drawImage(src, 0, 0)
  ctx.globalCompositeOperation = 'source-in'
  ctx.fillStyle = color
  ctx.fillRect(0, 0, out.width, out.height)
  return out
}

/**
 * Badge with no geometric shape: the optional plate and border hug the
 * logo's contour, and the cleared modules follow that same contour.
 */
function buildContourArt(b: Badge, s: number, clearance: number) {
  const pad = b.plate ? s * 0.06 : 0
  const bw = b.border * s
  const margin = Math.ceil(pad + bw + clearance) + 2
  const size = Math.ceil(s) + margin * 2
  const sil = silhouette(b, s, size)

  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx) {
    if (bw > 0) ctx.drawImage(dilate(sil, pad + bw, b.borderColor), 0, 0)
    if (pad > 0) ctx.drawImage(dilate(sil, pad, b.plateColor), 0, 0)
    ctx.drawImage(sil, 0, 0)
  }

  const zone = dilate(sil, pad + bw + clearance, '#000')
  const alpha = zone.getContext('2d')?.getImageData(0, 0, size, size).data
  /** True if any visible pixel of the cleared zone falls in the cell (art-local px). */
  const covers = (x: number, y: number, cell: number) => {
    if (!alpha) return false
    const xa = Math.max(0, Math.floor(x))
    const ya = Math.max(0, Math.floor(y))
    const xb = Math.min(size, Math.ceil(x + cell))
    const yb = Math.min(size, Math.ceil(y + cell))
    for (let py = ya; py < yb; py++) {
      for (let px = xa; px < xb; px++) if (alpha[(py * size + px) * 4 + 3] > 40) return true
    }
    return false
  }
  return { canvas, size, covers }
}

function drawBadge(ctx: CanvasRenderingContext2D, b: Badge, x0: number, y0: number, s: number) {
  const cx = x0 + s / 2
  const cy = y0 + s / 2
  if (b.plate) {
    ctx.fillStyle = b.plateColor
    shapePath(ctx, b.plateShape, x0, y0, s)
    ctx.fill()
  }
  // Usable square inside the plate.
  const inner = b.plate ? s * (b.plateShape === 'circle' ? 0.68 : 0.82) : s
  if (b.mode === 'logo' && b.logo) {
    const img = b.logo
    const ratio = Math.min(inner / img.naturalWidth, inner / img.naturalHeight)
    const w = img.naturalWidth * ratio
    const h = img.naturalHeight * ratio
    ctx.save()
    if (b.plate) {
      shapePath(ctx, b.plateShape, x0, y0, s)
      ctx.clip()
    }
    ctx.drawImage(img, cx - w / 2, cy - h / 2, w, h)
    ctx.restore()
  } else {
    const lines = splitLines(b.text)
    const fs = fitFontSize(ctx, lines, b, inner, inner * 0.7)
    ctx.fillStyle = b.color
    drawLines(ctx, lines, b, fs, cx, cy)
  }
  if (b.border > 0) {
    // Stroke inside the plate edge so it never covers extra modules.
    const lw = b.border * s
    ctx.lineWidth = lw
    ctx.strokeStyle = b.borderColor
    shapePath(ctx, b.plateShape, x0 + lw / 2, y0 + lw / 2, s - lw)
    ctx.stroke()
  }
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

  // Badges (logos / text plates) and the modules they clear.
  const clearance = cell * 0.5
  const plates = d.badges
    .filter((b) => (b.mode === 'logo' ? b.logo !== null : splitLines(b.text).length > 0))
    .map((b) => {
      const s = b.size * qrW
      const cx = qx + b.x * qrW
      const cy = qy + b.y * qrW
      const art = b.plateShape === 'none' ? buildContourArt(b, s, clearance) : null
      return { b, s, cx, cy, x0: cx - s / 2, y0: cy - s / 2, art }
    })
  const isCleared = (r: number, col: number) => {
    const x0 = qx + col * cell
    const y0 = qy + r * cell
    return plates.some((p) => {
      if (p.art) return p.art.covers(x0 - (p.cx - p.art.size / 2), y0 - (p.cy - p.art.size / 2), cell)
      if (p.b.plateShape === 'circle') {
        const nx = Math.max(x0, Math.min(p.cx, x0 + cell))
        const ny = Math.max(y0, Math.min(p.cy, y0 + cell))
        return Math.hypot(nx - p.cx, ny - p.cy) < p.s / 2 + clearance
      }
      return (
        x0 + cell > p.x0 - clearance &&
        x0 < p.x0 + p.s + clearance &&
        y0 + cell > p.y0 - clearance &&
        y0 < p.y0 + p.s + clearance
      )
    })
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

  for (const p of plates) {
    if (p.art) ctx.drawImage(p.art.canvas, p.cx - p.art.size / 2, p.cy - p.art.size / 2)
    else drawBadge(ctx, p.b, p.x0, p.y0, p.s)
  }

  drawLabel(ctx, d.top, size, 0, topH)
  drawLabel(ctx, d.bottom, size, topH + size, bottomH)

  return { version: qr.version }
}
