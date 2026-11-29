import { useEffect, useRef, useState, type ReactNode } from 'react'
import jsQR from 'jsqr'
import {
  defaultDesign,
  fontCss,
  renderQR,
  newBadge,
  type Badge,
  type BadgeMode,
  type Design,
  type ECLevel,
  type LabelOpts,
  type PlateShape,
  type TextOpts,
  type Weight,
} from './qr/render'

/** Fonts loaded from Google Fonts in index.html, plus a few system ones. */
const FONTS = [
  'Poppins',
  'Montserrat',
  'Bebas Neue',
  'Roboto Slab',
  'Pacifico',
  'Lobster',
  'Permanent Marker',
  'Arial',
  'Georgia',
  'Courier New',
]

const EXPORT_SIZES = [512, 1024, 2048]
const PREVIEW_SIZE = 1024
const SCAN_SIZE = 640

type ScanState = 'checking' | 'ok' | 'fail'
type SubKey = 'eyes' | 'mask' | 'top' | 'bottom'
const MAX_BADGES = 4

const POSITIONS: [string, number, number][] = [
  ['Centro', 0.5, 0.5],
  ['Arriba', 0.5, 0.08],
  ['Abajo', 0.5, 0.92],
  ['Izquierda', 0.08, 0.5],
  ['Derecha', 0.92, 0.5],
]

export default function App() {
  const [design, setDesign] = useState<Design>(defaultDesign)
  const [exportSize, setExportSize] = useState(1024)
  const [error, setError] = useState<string | null>(null)
  const [version, setVersion] = useState(0)
  const [scan, setScan] = useState<ScanState>('checking')
  const [fontsTick, setFontsTick] = useState(0)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  const update = (p: Partial<Design>) => setDesign((d) => ({ ...d, ...p }))
  const patch = <K extends SubKey>(key: K, p: Partial<Design[K]>) =>
    setDesign((d) => ({ ...d, [key]: { ...d[key], ...p } }))

  // Make sure web fonts are loaded before drawing them on the canvas.
  const usedFonts = [design.mask, design.top, design.bottom, ...design.badges]
    .map((t) => `${t.weight}|${t.font}`)
    .join(',')
  useEffect(() => {
    const loads = usedFonts.split(',').map((s) => {
      const [weight, font] = s.split('|')
      return document.fonts.load(fontCss({ font, weight: Number(weight) }, 40)).catch(() => [])
    })
    let cancelled = false
    Promise.all(loads).then(() => !cancelled && setFontsTick((t) => t + 1))
    return () => {
      cancelled = true
    }
  }, [usedFonts])

  // Preview render + scan check (debounced).
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const res = renderQR(canvas, design, PREVIEW_SIZE)
    setError(res.error ?? null)
    if (res.version) setVersion(res.version)
    if (res.error) {
      setScan('fail')
      return
    }
    setScan('checking')
    const t = window.setTimeout(() => {
      const c = document.createElement('canvas')
      renderQR(c, design, SCAN_SIZE, { opaque: true })
      const ctx = c.getContext('2d')
      if (!ctx) return
      const img = ctx.getImageData(0, 0, c.width, c.height)
      const result = jsQR(img.data, img.width, img.height, { inversionAttempts: 'attemptBoth' })
      setScan(result && result.data === (design.content || ' ') ? 'ok' : 'fail')
    }, 250)
    return () => window.clearTimeout(t)
  }, [design, fontsTick])

  const patchBadge = (id: number, p: Partial<Badge>) =>
    setDesign((d) => ({ ...d, badges: d.badges.map((b) => (b.id === id ? { ...b, ...p } : b)) }))

  const addBadge = () =>
    setDesign((d) => {
      const id = Math.max(0, ...d.badges.map((b) => b.id)) + 1
      // First logo goes in the center; the next ones default to a small plate at the bottom.
      const b = d.badges.length === 0 ? newBadge(id) : newBadge(id, { size: 0.12, y: 0.92 })
      return { ...d, badges: [...d.badges, b] }
    })

  const download = () => {
    const c = document.createElement('canvas')
    renderQR(c, design, exportSize)
    const a = document.createElement('a')
    a.href = c.toDataURL('image/png')
    a.download = `qr-${exportSize}.png`
    a.click()
  }

  const { eyes, mask } = design

  return (
    <div className="app">
      <header className="topbar">
        <h1>Diseñador de QR</h1>
      </header>

      <main className="layout">
        <section className="controls">
          <Panel title="Contenido">
            <textarea
              rows={3}
              value={design.content}
              placeholder="Escribe un texto o pega una URL"
              onChange={(e) => update({ content: e.target.value })}
            />
            <div className="row">
              <Field label="Corrección de errores">
                <select
                  value={design.ecLevel}
                  onChange={(e) => update({ ecLevel: e.target.value as ECLevel })}
                >
                  <option value="L">Baja (7%)</option>
                  <option value="M">Media (15%)</option>
                  <option value="Q">Alta (25%)</option>
                  <option value="H">Máxima (30%)</option>
                </select>
              </Field>
              <Range
                label="Margen"
                value={design.margin}
                min={0}
                max={8}
                step={1}
                format={(v) => `${v}`}
                onChange={(v) => update({ margin: v })}
              />
            </div>
            <Range
              label="Detalle (módulos)"
              value={design.minVersion}
              min={0}
              max={15}
              step={1}
              format={(v) => (v === 0 ? `automático (${17 + version * 4}×${17 + version * 4})` : `${17 + Math.max(v, version) * 4}×${17 + Math.max(v, version) * 4}`)}
              onChange={(v) => update({ minVersion: v })}
            />
          </Panel>

          <Panel title="Colores">
            <div className="row">
              <ColorField label="Color del QR" value={design.fgColor} onChange={(v) => update({ fgColor: v })} />
              <ColorField
                label="Fondo"
                value={design.bgColor}
                disabled={design.transparentBg}
                onChange={(v) => update({ bgColor: v })}
              />
            </div>
            <Check
              label="Fondo transparente"
              checked={design.transparentBg}
              onChange={(v) => update({ transparentBg: v })}
            />
            <Check
              label="Color distinto para los ojos (esquinas)"
              checked={eyes.custom}
              onChange={(v) => patch('eyes', { custom: v })}
            />
            {eyes.custom && (
              <div className="row">
                <ColorField label="Marco" value={eyes.frameColor} onChange={(v) => patch('eyes', { frameColor: v })} />
                <ColorField label="Centro" value={eyes.innerColor} onChange={(v) => patch('eyes', { innerColor: v })} />
              </div>
            )}
          </Panel>

          <Panel
            title="Texto dibujado en el QR"
            hint="Los módulos que caen dentro de las letras toman otro color; el QR sigue siendo escaneable."
            toggle={{ checked: mask.enabled, onChange: (v) => patch('mask', { enabled: v }) }}
          >
            {mask.enabled && (
              <>
                <textarea
                  rows={2}
                  value={mask.text}
                  placeholder="Texto (Enter para otra línea)"
                  onChange={(e) => patch('mask', { text: e.target.value })}
                />
                <TextStyle value={mask} onChange={(p) => patch('mask', p)} colorLabel="Color del texto" />
                <Range
                  label="Tamaño"
                  value={mask.scale}
                  min={0.3}
                  max={1}
                  step={0.01}
                  format={(v) => `${Math.round(v * 100)}%`}
                  onChange={(v) => patch('mask', { scale: v })}
                />
                <Range
                  label="Posición vertical"
                  value={mask.offsetY}
                  min={-0.4}
                  max={0.4}
                  step={0.01}
                  format={(v) => (v === 0 ? 'centro' : v < 0 ? `↑ ${Math.round(-v * 100)}%` : `↓ ${Math.round(v * 100)}%`)}
                  onChange={(v) => patch('mask', { offsetY: v })}
                />
                <p className="hint">Consejo: sube el «Detalle» para que las letras se vean más nítidas.</p>
                <Check
                  label="Rellenar también los módulos claros dentro del texto"
                  checked={mask.tint}
                  onChange={(v) => patch('mask', { tint: v })}
                />
                {mask.tint && (
                  <ColorField
                    label="Color de relleno (usa un tono claro)"
                    value={mask.tintColor}
                    onChange={(v) => patch('mask', { tintColor: v })}
                  />
                )}
              </>
            )}
          </Panel>

          {design.badges.map((b, i) => (
            <BadgePanel
              key={b.id}
              index={i}
              badge={b}
              onChange={(p) => patchBadge(b.id, p)}
              onRemove={() => update({ badges: design.badges.filter((x) => x.id !== b.id) })}
            />
          ))}
          {design.badges.length < MAX_BADGES && (
            <button className="add" onClick={addBadge}>
              + Agregar logo
            </button>
          )}
          {design.badges.length > 0 && design.ecLevel !== 'H' && (
            <p className="warn">Con logos sobre el QR conviene usar corrección «Máxima».</p>
          )}

          <LabelPanel title="Texto arriba" value={design.top} onChange={(p) => patch('top', p)} />
          <LabelPanel title="Texto abajo" value={design.bottom} onChange={(p) => patch('bottom', p)} />
        </section>

        <aside className="preview">
          <div className="canvas-wrap">
            <canvas ref={canvasRef} />
          </div>
          {error ? (
            <p className="status fail">{error}</p>
          ) : (
            <p className={`status ${scan}`}>
              {scan === 'checking' && 'Comprobando…'}
              {scan === 'ok' && '✓ Se puede escanear'}
              {scan === 'fail' &&
                '⚠ No se pudo leer. Sube el contraste, achica el logo o el texto, o usa corrección máxima.'}
            </p>
          )}
          <div className="export">
            <select value={exportSize} onChange={(e) => setExportSize(Number(e.target.value))}>
              {EXPORT_SIZES.map((s) => (
                <option key={s} value={s}>
                  {s} px
                </option>
              ))}
            </select>
            <button className="primary" onClick={download} disabled={!!error}>
              Descargar PNG
            </button>
          </div>
        </aside>
      </main>
    </div>
  )
}

/* ---------- small UI pieces ---------- */

function BadgePanel(props: {
  index: number
  badge: Badge
  onChange: (p: Partial<Badge>) => void
  onRemove: () => void
}) {
  const { badge: b, onChange } = props
  const onFile = (file: File | undefined) => {
    if (!file) return
    const img = new Image()
    img.onload = () => onChange({ logo: img })
    img.src = URL.createObjectURL(file)
  }
  const pct = (v: number) => `${Math.round(v * 100)}%`
  return (
    <Panel title={`Logo ${props.index + 1}`} action={{ label: 'Quitar', onClick: props.onRemove }}>
      <div className="segmented">
        {(
          [
            ['logo', 'Imagen'],
            ['text', 'Texto'],
          ] as [BadgeMode, string][]
        ).map(([m, label]) => (
          <button key={m} className={b.mode === m ? 'active' : ''} onClick={() => onChange({ mode: m })}>
            {label}
          </button>
        ))}
      </div>

      {b.mode === 'logo' ? (
        <Field label="Imagen (PNG, JPG, SVG)">
          <input type="file" accept="image/*" onChange={(e) => onFile(e.target.files?.[0])} />
        </Field>
      ) : (
        <>
          <textarea rows={2} value={b.text} onChange={(e) => onChange({ text: e.target.value })} />
          <TextStyle value={b} onChange={onChange} colorLabel="Color del texto" />
        </>
      )}

      <Field label="Posición">
        <div className="chips">
          {POSITIONS.map(([label, x, y]) => (
            <button
              key={label}
              className={b.x === x && b.y === y ? 'active' : ''}
              onClick={() => onChange({ x, y })}
            >
              {label}
            </button>
          ))}
        </div>
      </Field>
      <div className="row">
        <Range label="Horizontal" value={b.x} min={0} max={1} step={0.01} format={pct} onChange={(x) => onChange({ x })} />
        <Range label="Vertical" value={b.y} min={0} max={1} step={0.01} format={pct} onChange={(y) => onChange({ y })} />
      </div>
      <Range
        label="Tamaño"
        value={b.size}
        min={0.06}
        max={0.35}
        step={0.01}
        format={pct}
        onChange={(size) => onChange({ size })}
      />

      <Check label="Placa de fondo" checked={b.plate} onChange={(plate) => onChange({ plate })} />
      <div className="row">
        <Field label="Forma">
          <select value={b.plateShape} onChange={(e) => onChange({ plateShape: e.target.value as PlateShape })}>
            <option value="none">Sin forma (sigue el logo)</option>
            <option value="circle">Círculo</option>
            <option value="rounded">Redondeada</option>
            <option value="square">Cuadrada</option>
          </select>
        </Field>
        {b.plate && (
          <ColorField label="Color de placa" value={b.plateColor} onChange={(plateColor) => onChange({ plateColor })} />
        )}
      </div>
      <div className="row">
        <Range
          label="Borde"
          value={b.border}
          min={0}
          max={0.1}
          step={0.005}
          format={(v) => (v === 0 ? 'sin borde' : pct(v))}
          onChange={(border) => onChange({ border })}
        />
        {b.border > 0 && (
          <ColorField label="Color del borde" value={b.borderColor} onChange={(borderColor) => onChange({ borderColor })} />
        )}
      </div>
    </Panel>
  )
}

function Panel(props: {
  title: string
  hint?: string
  toggle?: { checked: boolean; onChange: (v: boolean) => void }
  action?: { label: string; onClick: () => void }
  children: ReactNode
}) {
  const { toggle } = props
  return (
    <div className="panel">
      <div className="panel-head">
        <h2>{props.title}</h2>
        {toggle && (
          <label className="switch" aria-label={props.title}>
            <input type="checkbox" checked={toggle.checked} onChange={(e) => toggle.onChange(e.target.checked)} />
            <span />
          </label>
        )}
        {props.action && (
          <button className="link" onClick={props.action.onClick}>
            {props.action.label}
          </button>
        )}
      </div>
      {props.hint && <p className="hint">{props.hint}</p>}
      {props.children}
    </div>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  )
}

function ColorField(props: { label: string; value: string; disabled?: boolean; onChange: (v: string) => void }) {
  return (
    <Field label={props.label}>
      <div className={`color ${props.disabled ? 'disabled' : ''}`}>
        <input
          type="color"
          value={props.value}
          disabled={props.disabled}
          onChange={(e) => props.onChange(e.target.value)}
        />
        {/* Uncontrolled so partial hex can be typed; remounts when the color changes elsewhere. */}
        <input
          key={props.value}
          type="text"
          defaultValue={props.value}
          disabled={props.disabled}
          maxLength={7}
          spellCheck={false}
          onChange={(e) => {
            const v = e.target.value.trim()
            if (/^#[0-9a-fA-F]{6}$/.test(v)) props.onChange(v.toLowerCase())
          }}
        />
      </div>
    </Field>
  )
}

function Check(props: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="check">
      <input type="checkbox" checked={props.checked} onChange={(e) => props.onChange(e.target.checked)} />
      {props.label}
    </label>
  )
}

function Range(props: {
  label: string
  value: number
  min: number
  max: number
  step: number
  format: (v: number) => string
  onChange: (v: number) => void
}) {
  return (
    <Field label={`${props.label}: ${props.format(props.value)}`}>
      <input
        type="range"
        min={props.min}
        max={props.max}
        step={props.step}
        value={props.value}
        onChange={(e) => props.onChange(Number(e.target.value))}
      />
    </Field>
  )
}

function TextStyle(props: { value: TextOpts; onChange: (p: Partial<TextOpts>) => void; colorLabel: string }) {
  const v = props.value
  return (
    <div className="row three">
      <Field label="Fuente">
        <select value={v.font} onChange={(e) => props.onChange({ font: e.target.value })}>
          {FONTS.map((f) => (
            <option key={f} value={f} style={{ fontFamily: f }}>
              {f}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Grosor">
        <select value={v.weight} onChange={(e) => props.onChange({ weight: Number(e.target.value) as Weight })}>
          <option value={400}>Normal</option>
          <option value={700}>Negrita</option>
          <option value={900}>Extra</option>
        </select>
      </Field>
      <ColorField label={props.colorLabel} value={v.color} onChange={(c) => props.onChange({ color: c })} />
    </div>
  )
}

function LabelPanel(props: { title: string; value: LabelOpts; onChange: (p: Partial<LabelOpts>) => void }) {
  const v = props.value
  return (
    <Panel title={props.title}>
      <textarea
        rows={1}
        value={v.text}
        placeholder="Ej.: ¡Escanéame!"
        onChange={(e) => props.onChange({ text: e.target.value })}
      />
      {v.text.trim() && (
        <>
          <TextStyle value={v} onChange={props.onChange} colorLabel="Color" />
          <Range
            label="Tamaño"
            value={v.size}
            min={3}
            max={15}
            step={0.5}
            format={(x) => `${x}`}
            onChange={(x) => props.onChange({ size: x })}
          />
        </>
      )}
    </Panel>
  )
}
