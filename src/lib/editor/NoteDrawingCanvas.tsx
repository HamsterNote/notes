import { Button, Icon, type IconName } from "@hamster-note/components"
import { DrawingSurface, type DrawingTool, type DrawingValue } from "@hamster-note/painting"
import { useState } from "react"
import { parseDrawingPayload, serializeDrawingPayload } from "../hnn/drawingPayload"
import type { NoteDrawingResult } from "./drawingEdit"

const tools: ReadonlyArray<{ tool: DrawingTool; icon: IconName; label: string }> = [
  { tool: "pen", icon: "pen", label: "画笔" },
  { tool: "line", icon: "line", label: "直线" },
  { tool: "rect", icon: "rectangle", label: "矩形" },
  { tool: "ellipse", icon: "ellipse", label: "椭圆" },
  { tool: "eraser", icon: "eraser", label: "橡皮" }
]

export function NoteDrawingCanvas({ data, persistent = true, disabled = false, onSave, onClose, onEditState }: {
  data: string
  persistent?: boolean
  disabled?: boolean
  onSave: (data: string) => Promise<NoteDrawingResult>
  onClose: () => void
  onEditState?: (state: { dirty: boolean; drawing: boolean; saving: boolean }) => void
}) {
  const [initial] = useState(() => parseDrawingPayload(data))
  const [confirmedData, setConfirmedData] = useState(data)
  const [value, setValue] = useState<DrawingValue>(() => initial.ok ? initial.value : { strokes: [] })
  const [tool, setTool] = useState<DrawingTool>("pen")
  const [color, setColor] = useState("#111827")
  const [dirty, setDirty] = useState(false)
  const [drawing, setDrawing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string>()

  function updatePointer(next: boolean) {
    setDrawing(next)
    onEditState?.({ dirty, drawing: next, saving })
  }

  async function save() {
    if (disabled || saving || drawing || !initial.ok) return
    const serialized = serializeDrawingPayload({
      schemaVersion: 2,
      strokes: value.strokes.map(stroke => ({
        ...stroke,
        points: stroke.points.map(({ x, y, pressure }) => ({ x, y, ...(pressure === undefined ? {} : { pressure }) }))
      }))
    })
    if (!serialized.ok) {
      setError(serialized.error.message)
      return
    }
    setSaving(true)
    setError(undefined)
    onEditState?.({ dirty, drawing: false, saving: true })
    let pendingChanges = dirty
    try {
      const result = await onSave(dirty ? serialized.value : confirmedData)
      if (result.kind === "failed") setError(result.message)
      else {
        pendingChanges = false
        setConfirmedData(result.target.data)
        setDirty(false)
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "绘图保存失败，请重试")
    } finally {
      setSaving(false)
      onEditState?.({ dirty: pendingChanges, drawing: false, saving: false })
    }
  }

  return <div className="hn-editor-drawing" data-note-drawing-canvas>
    <div className="hn-editor-drawing__toolbar" role="toolbar" aria-label="画板工具">
      {initial.ok && tools.map(item => <Button key={item.tool} size="small"
        variant={item.tool === tool ? "primary" : "secondary"} aria-pressed={tool === item.tool}
        aria-label={item.label} title={item.label}
        disabled={disabled || saving || drawing} onClick={() => setTool(item.tool)}><Icon name={item.icon} /></Button>)}
      {initial.ok && <input type="color" aria-label="笔画颜色" value={color} disabled={disabled || saving || drawing}
        onChange={event => setColor(event.currentTarget.value)} />}
      <span className="hn-editor-drawing__actions">
        <Button variant="secondary" size="small" disabled={disabled || saving} onClick={onClose}>返回笔记</Button>
        {initial.ok && <Button variant="primary" size="small" disabled={disabled || saving || drawing} onClick={() => void save()}>
          {saving ? "保存中" : persistent ? "保存绘图" : "应用绘图"}
        </Button>}
      </span>
    </div>
    {error && <div role="alert">{error}</div>}
    {!initial.ok ? <div role="alert">{initial.error.message}</div> :
      <div className="hn-editor-drawing__surface" inert={disabled || saving}
        onPointerDownCapture={() => updatePointer(true)} onPointerUpCapture={() => updatePointer(false)}
        onPointerCancelCapture={() => updatePointer(false)} onLostPointerCapture={() => updatePointer(false)}>
        <DrawingSurface value={value} tool={tool} strokeColor={color} eraserCommitMode="on-release"
          testID="hn-editor-drawing-surface" virtualPaper
          onChange={next => {
            setValue(next)
            setDirty(true)
            onEditState?.({ dirty: true, drawing: false, saving: false })
          }} />
      </div>}
  </div>
}
