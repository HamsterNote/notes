import type { Editor } from "@tiptap/core"
import { closeHistory } from "@tiptap/pm/history"
import type { Node as PmNode } from "@tiptap/pm/model"
import type { Transaction } from "@tiptap/pm/state"
import { encodeHnn, type HnnDocument } from "../hnn/codec"
import { parseDrawingPayload, serializeDrawingPayload } from "../hnn/drawingPayload"

export type NoteDrawingTarget = Readonly<{
  nodeId: string
  /** 当前笔记会话中的不透明修订值。 */
  revision: string
  data: string
}>

export type NoteDrawingFailure = Readonly<{
  kind: "failed"
  reason: "missing" | "conflict" | "invalid" | "save" | "busy"
  message: string
}>

export type NoteDrawingResult =
  | Readonly<{ kind: "saved" | "applied"; target: NoteDrawingTarget }>
  | NoteDrawingFailure

export type NoteDrawingControls = Readonly<{
  submit(revision: string, data: string): Promise<NoteDrawingResult>
  close(): void
}>

export type NoteDrawingOpen = (target: NoteDrawingTarget, controls: NoteDrawingControls) => Promise<void>

export function drawingFailure(reason: NoteDrawingFailure["reason"], message: string): NoteDrawingFailure {
  return { kind: "failed", reason, message }
}

function findDrawing(doc: PmNode, nodeId: string): { node: PmNode; pos: number } | undefined {
  let match: { node: PmNode; pos: number } | undefined
  doc.descendants((node, pos) => {
    if (match) return false
    if (node.type.name === "drawing" && node.attrs["nodeId"] === nodeId) match = { node, pos }
    return !match
  })
  return match
}

export function focusDrawing(editor: Editor, nodeId: string): void {
  if (editor.isDestroyed) return
  const match = findDrawing(editor.state.doc, nodeId)
  const element = match && editor.view.nodeDOM(match.pos)
  if (element instanceof HTMLElement) element.querySelector("button")?.focus()
}

export function openDrawingAt(editor: Editor, pos: number): void {
  const element = editor.view.nodeDOM(pos)
  if (element instanceof HTMLElement) element.querySelector<HTMLButtonElement>("button")?.click()
}

export function readDrawingTarget(editor: Editor, nodeId: string, revision: string): NoteDrawingTarget | NoteDrawingFailure {
  const match = !editor.isDestroyed && findDrawing(editor.state.doc, nodeId)
  if (!match) return drawingFailure("missing", "绘图块已不存在")
  const data = match.node.attrs["data"] as string
  const parsed = parseDrawingPayload(data)
  if (!parsed.ok) return drawingFailure("invalid", parsed.error.message)
  return { nodeId, revision, data }
}

export function prepareDrawingEdit(editor: Editor, target: NoteDrawingTarget, data: string):
  | { kind: "ready"; transaction: Transaction | null; document: HnnDocument; data: string }
  | NoteDrawingFailure {
  const match = !editor.isDestroyed && findDrawing(editor.state.doc, target.nodeId)
  if (!match) return drawingFailure("missing", "绘图块已不存在")
  if (match.node.attrs["data"] !== target.data) return drawingFailure("conflict", "绘图块已更改，请重新打开")
  const parsed = parseDrawingPayload(data)
  if (!parsed.ok) return drawingFailure("invalid", parsed.error.message)
  const normalized = serializeDrawingPayload(parsed.value)
  if (!normalized.ok) return drawingFailure("invalid", normalized.error.message)
  const transaction = data === target.data || normalized.value === target.data ? null
    : closeHistory(editor.state.tr.setNodeMarkup(match.pos, undefined, { ...match.node.attrs, data: normalized.value }))
  try {
    return {
      kind: "ready",
      transaction,
      document: encodeHnn(transaction?.doc ?? editor.state.doc),
      data: transaction ? normalized.value : target.data
    }
  } catch (error) {
    return drawingFailure("invalid", error instanceof Error ? error.message : String(error))
  }
}

export function isCurrentDrawingTarget(editor: Editor, target: NoteDrawingTarget): boolean {
  return !editor.isDestroyed && findDrawing(editor.state.doc, target.nodeId)?.node.attrs["data"] === target.data
}
