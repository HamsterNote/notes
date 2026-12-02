import { resolveStrokeStyle, type DrawingPointV2, type DrawingStrokeV2 } from "@hamster-note/painting"
import { parseDrawingPayload } from "./drawingPayload"

const namespace = "http://www.w3.org/2000/svg"
const maxHeight = 160

type Geometry = {
  tag: "ellipse" | "line" | "path" | "polygon" | "rect"
  attrs: Record<string, string | number>
  points: readonly DrawingPointV2[]
  width?: number
}

function segment(first: DrawingPointV2, last: DrawingPointV2, width?: number): Geometry {
  return {
    tag: "line",
    attrs: { x1: first.x, y1: first.y, x2: last.x, y2: last.y },
    points: [first, last],
    ...(width === undefined ? {} : { width })
  }
}

function strokeGeometry(stroke: DrawingStrokeV2, width: number): Geometry[] {
  const { points, tool } = stroke
  const first = points[0]
  const last = points.at(-1)
  if (!first || !last) return []
  if (tool === "rect" || tool === "ellipse") {
    const x = Math.min(first.x, last.x), y = Math.min(first.y, last.y)
    const w = Math.abs(first.x - last.x), h = Math.abs(first.y - last.y)
    if (w === 0 || h === 0) return []
    return [tool === "rect" ? { tag: "rect", attrs: { x, y, width: w, height: h }, points: [first, last] }
      : { tag: "ellipse", attrs: { cx: x + w / 2, cy: y + h / 2, rx: w / 2, ry: h / 2 }, points: [first, last] }]
  }
  if (tool === "polygon") return [{
    tag: "polygon", attrs: { points: points.map(({ x, y }) => `${x},${y}`).join(" ") }, points
  }]
  if (tool === "bezier") {
    if (points.length !== 4) return []
    const [, control1, control2] = points
    return [{
      tag: "path",
      attrs: { d: `M ${first.x} ${first.y} C ${control1!.x} ${control1!.y} ${control2!.x} ${control2!.y} ${last.x} ${last.y}` },
      points
    }]
  }
  if (tool === "pen" && points.length > 1 && points.some(point => point.pressure !== undefined)) {
    return points.slice(1).flatMap((point, index) => point.pressure === 0 ? []
      : [segment(points[index]!, point, width * (point.pressure ?? 1))])
  }
  if (points.length <= 2) return [segment(first, last)]
  let d = `M ${first.x} ${first.y}`
  points.slice(1, -1).forEach((point, index) => {
    if (tool === "line") d += ` L ${point.x} ${point.y}`
    else {
      const next = points[index + 2]!
      d += ` Q ${point.x} ${point.y} ${(point.x + next.x) / 2} ${(point.y + next.y) / 2}`
    }
  })
  return [{ tag: "path", attrs: { d: `${d} L ${last.x} ${last.y}` }, points }]
}

export function renderDrawingPreview(document: Document, data: string): { description: string; svg?: SVGSVGElement } {
  const parsed = parseDrawingPayload(data)
  if (!parsed.ok) return { description: "绘图数据无效" }
  const svg = document.createElementNS(namespace, "svg")
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity
  for (const stroke of parsed.value.strokes) {
    const closed = ["rect", "ellipse", "polygon"].includes(stroke.tool)
    const style = resolveStrokeStyle(stroke, { isClosedShape: closed, fallbackColor: "black", fallbackWidth: 2 })
    for (const geometry of strokeGeometry(stroke, style.strokeWidth ?? 2)) {
      const width = geometry.width ?? style.strokeWidth ?? 2
      const padding = width / 2
      for (const point of geometry.points) {
        left = Math.min(left, point.x - padding)
        top = Math.min(top, point.y - padding)
        right = Math.max(right, point.x + padding)
        bottom = Math.max(bottom, point.y + padding)
      }
      const element = document.createElementNS(namespace, geometry.tag)
      const attrs = { ...geometry.attrs, fill: style.fill, stroke: style.stroke, "stroke-width": width,
        "fill-opacity": style.fillOpacity, "stroke-dasharray": style.strokeDasharray, "stroke-dashoffset": style.strokeDashoffset,
        "stroke-linecap": "round", "stroke-linejoin": geometry.tag === "rect" ? "miter" : "round" }
      for (const [name, value] of Object.entries(attrs)) {
        if (value !== undefined) element.setAttribute(name, String(value))
      }
      svg.append(element)
    }
  }
  if (!svg.childElementCount) return { description: "空白绘图" }
  const width = Math.max(right - left, 0.001)
  const height = Math.max(bottom - top, 0.001)
  svg.setAttribute("class", "hn-editor-drawing-preview")
  svg.setAttribute("viewBox", `${left} ${top} ${width} ${height}`)
  svg.setAttribute("width", String(Math.min(width, maxHeight * width / height)))
  svg.setAttribute("height", String(Math.min(height, maxHeight)))
  svg.setAttribute("aria-hidden", "true")
  return { description: `${parsed.value.strokes.length} 条笔画`, svg }
}
