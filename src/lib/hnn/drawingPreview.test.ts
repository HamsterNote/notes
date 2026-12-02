// @vitest-environment jsdom
import { expect, it } from "vitest"
import { HNN_DRAWING_EMPTY_DATA } from "./drawingPayload"
import { renderDrawingPreview } from "./drawingPreview"

it("shows a placeholder for empty or invalid data without creating an SVG", () => {
  expect(renderDrawingPreview(document, HNN_DRAWING_EMPTY_DATA)).toEqual({ description: "空白绘图" })
  expect(renderDrawingPreview(document, "invalid")).toEqual({ description: "绘图数据无效" })
})

it.each([[10, 390], [390, 10]])("fits and preserves drawing bounds for %s by %s", (width, height) => {
  const data = JSON.stringify({ schemaVersion: 2, strokes: [{
    schemaVersion: 2, id: "rect", tool: "rect", points: [{ x: 5, y: 5 }, { x: 5 + width, y: 5 + height }],
    strokeWidth: 6, strokeColor: "#123456", fillColor: "#abc", fillOpacity: 0.3
  }] })
  const { svg } = renderDrawingPreview(document, data)
  expect(svg?.getAttribute("viewBox")).toBe(`2 2 ${width + 6} ${height + 6}`)
  expect(Number(svg?.getAttribute("height"))).toBeLessThanOrEqual(160)
  expect(Number(svg?.getAttribute("width")) / Number(svg?.getAttribute("height"))).toBeCloseTo((width + 6) / (height + 6))
  expect(svg?.firstElementChild?.getAttribute("fill")).toBe("#abc")
  expect(svg?.firstElementChild?.getAttribute("fill-opacity")).toBe("0.3")
})
