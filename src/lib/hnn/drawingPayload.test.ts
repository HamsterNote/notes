import { describe, expect, it } from "vitest"
import { HNN_LIMITS } from "./limits"
import { decodeHnn, encodeHnn } from "./codec"
import { exportMarkdown, importMarkdown } from "./markdown"
import { jsonStringBytes } from "./stringBytes"

import {
  HNN_DRAWING_EMPTY_DATA,
  parseDrawingPayload,
  serializeDrawingPayload
} from "./drawingPayload"

const drawing = (overrides: Record<string, unknown> = {}) => ({
  strokes: [
    {
      id: "stroke-1",
      tool: "pen",
      points: [{ x: 10, y: 20, pressure: 0.5 }],
      strokeColor: "#112233",
      strokeWidth: 2
    }
  ],
  ...overrides
})

describe("HNN drawing payload", () => {
  it("提供可直接写入新节点的 canonical 空 data", () => {
    expect(parseDrawingPayload(HNN_DRAWING_EMPTY_DATA)).toEqual({
      ok: true,
      value: { strokes: [], schemaVersion: 2 }
    })
    expect(serializeDrawingPayload(JSON.parse(HNN_DRAWING_EMPTY_DATA) as unknown)).toEqual({
      ok: true,
      value: HNN_DRAWING_EMPTY_DATA
    })
  })

  it("验证后交由 painting normalize，并输出 minified v2 JSON", () => {
    const input = drawing()
    const serialized = serializeDrawingPayload(input)

    expect(serialized).toEqual({
      ok: true,
      value: "{\"strokes\":[{\"schemaVersion\":2,\"id\":\"stroke-1\",\"points\":[{\"x\":10,\"y\":20,\"pressure\":0.5}],\"strokeColor\":\"#112233\",\"strokeWidth\":2,\"tool\":\"pen\"}],\"schemaVersion\":2}"
    })
    expect(input).toEqual(drawing())
  })

  it("完整保存超过旧每笔和整幅点数上限的原始坐标与笔压", () => {
    const points = Array.from({ length: 2_100 }, (_, index) => ({
      x: Math.sin(index / 22) * 130,
      y: Math.cos(index / 31) * 90,
      pressure: 0.18 + (index % 70) / 100
    }))
    const stroke = { ...drawing().strokes[0], points }
    const result = serializeDrawingPayload({ schemaVersion: 2, strokes: [stroke] })
    if (!result.ok) throw new Error(result.error.message)
    expect(jsonStringBytes(result.value)).toBeGreaterThan(8192)

    const shell = encodeHnn({
      type: "doc",
      content: [{
        type: "drawing",
        attrs: { nodeId: "123e4567-e89b-42d3-a456-426614174000", data: result.value }
      }]
    })
    expect(encodeHnn(decodeHnn(shell))).toEqual(shell)
    const imported = importMarkdown(exportMarkdown(shell).markdown)
    if (!imported.document) throw new Error(JSON.stringify(imported.diagnostics))
    expect(decodeHnn(imported.document).firstChild?.attrs["data"]).toBe(result.value)

    const reloaded = parseDrawingPayload(result.value)
    if (!reloaded.ok) throw new Error(reloaded.error.message)
    expect(reloaded.value.strokes).toEqual([{ ...stroke, schemaVersion: 2 }])
  })

  it("绘图恰好 1 MiB 可读，转义后多一字节报可读提示，普通属性仍受原上限限制", () => {
    const data = HNN_DRAWING_EMPTY_DATA.padEnd(
      HNN_LIMITS.maxDrawingAttrBytes - jsonStringBytes(HNN_DRAWING_EMPTY_DATA) + HNN_DRAWING_EMPTY_DATA.length
    )
    expect(jsonStringBytes(data)).toBe(HNN_LIMITS.maxDrawingAttrBytes)
    expect(parseDrawingPayload(data)).toMatchObject({ ok: true })
    expect(parseDrawingPayload(data + " ")).toMatchObject({
      ok: false,
      error: { code: "attr-json-too-large", message: "这幅画太大，保存失败" }
    })
    const attrs = { nodeId: "123e4567-e89b-42d3-a456-426614174000", data }
    const doc = { type: "doc", content: [{ type: "drawing", attrs }] }
    expect(() => encodeHnn(decodeHnn(encodeHnn(doc)))).not.toThrow()
    expect(() => encodeHnn({ type: "doc", content: [{ type: "card", attrs }] })).toThrow("8192")
  })

  it("拒绝 normalize 会静默忽略的非法 JSON/形状、未知字段、重复 id 和非有限点", () => {
    expect(parseDrawingPayload("{not-json")).toMatchObject({ ok: false, error: { code: "invalid-json" } })
    expect(parseDrawingPayload(JSON.stringify({ strokes: "not-an-array" }))).toMatchObject({ ok: false, error: { code: "invalid-value", path: "/strokes" } })
    expect(serializeDrawingPayload(drawing({ extra: true }))).toMatchObject({ ok: false, error: { code: "unknown-key", path: "/extra" } })
    expect(serializeDrawingPayload(drawing({ strokes: [{ id: "stroke-1", tool: "pen", points: [{ x: Number.POSITIVE_INFINITY, y: 0 }] }] }))).toMatchObject({ ok: false, error: { code: "invalid-value", path: "/strokes/0/points/0" } })
    expect(serializeDrawingPayload(drawing({ strokes: [drawing().strokes[0], { ...drawing().strokes[0] }] }))).toMatchObject({ ok: false, error: { code: "duplicate-id" } })
  })

  it("不把非法旧 payload 替换为空画板", () => {
    const malformed = JSON.stringify({ strokes: [{ id: "bad", tool: "eraser", points: [] }] })
    const result = parseDrawingPayload(malformed)

    expect(result).toMatchObject({ ok: false, error: { code: "invalid-value", path: "/strokes/0/tool" } })
    expect(result).not.toMatchObject({ ok: true, value: { strokes: [] } })
  })

  it("仅接受固定 SVG paint，拒绝 url()/var()/控制字符而保留 DrawingSurface 默认 black", () => {
    for (const color of ["#abc", "#abcd", "#A1B2C3", "#a1b2c3d4", "black"]) {
      expect(serializeDrawingPayload(drawing({ strokes: [{ id: "stroke-1", tool: "pen", points: [], strokeColor: color, fillColor: color }] }))).toMatchObject({ ok: true })
    }
    expect(serializeDrawingPayload(drawing({ strokes: [{ id: "stroke-1", tool: "rect", points: [], strokeColor: "black", fillColor: "none" }] }))).toMatchObject({ ok: true })
    for (const color of ["url(#paint)", "var(--paint)", "#123456\n", "currentColor", "red", "none"]) {
      expect(serializeDrawingPayload(drawing({ strokes: [{ id: "stroke-1", tool: "pen", points: [], strokeColor: color }] }))).toMatchObject({ ok: false, error: { path: "/strokes/0/strokeColor" } })
    }
    for (const color of ["url(#paint)", "var(--paint)", "#123456\u0000"]) {
      expect(parseDrawingPayload(JSON.stringify({ strokes: [{ id: "legacy", tool: "rect", points: [], fillColor: color }] }))).toMatchObject({ ok: false, error: { path: "/strokes/0/fillColor" } })
    }
  })

})
