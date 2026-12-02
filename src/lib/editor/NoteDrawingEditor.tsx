import type { Editor } from "@tiptap/core"
import { useLayoutEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { createHnnNodeId } from "../hnn/nodeId"
import { registerDrawingOpen } from "../hnn/drawingOpen"
import { drawingFailure, focusDrawing, isCurrentDrawingTarget, readDrawingTarget,
  type NoteDrawingOpen, type NoteDrawingResult, type NoteDrawingTarget } from "./drawingEdit"
import { NoteDrawingCanvas } from "./NoteDrawingCanvas"

type DrawingUI = {
  target: NoteDrawingTarget
  anchor: HTMLButtonElement
  local: boolean
  valid: boolean
  submitting: boolean
}

export function NoteDrawingEditor({ editor, theme, persistent, onOpen, submit, begin, end, frozen = false, change, canClose }: {
  editor: Editor
  theme: "light" | "dark"
  persistent: boolean
  onOpen?: NoteDrawingOpen | undefined
  submit: (target: NoteDrawingTarget, data: string) => Promise<NoteDrawingResult>
  begin?: () => boolean
  end?: () => void
  frozen?: boolean
  change?: () => void
  canClose?: () => boolean
}) {
  const active = useRef<DrawingUI>(null)
  const [local, setLocal] = useState<DrawingUI | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const callbacks = useRef({ onOpen, submit, begin, end })
  useLayoutEffect(() => { callbacks.current = { onOpen, submit, begin, end } })
  useLayoutEffect(() => {
    const editorTransaction = () => {
      const current = active.current
      if (current && !current.submitting && !isCurrentDrawingTarget(editor, current.target)) current.valid = false
    }
    editor.on("transaction", editorTransaction)
    const unregister = registerDrawingOpen(editor, (nodeId, anchor) => {
      const options = callbacks.current
      anchor.parentElement?.querySelector(".hn-editor-drawing-error")?.remove()
      const announce = (message: string) => {
        if (!anchor.isConnected) return
        const alert = anchor.ownerDocument.createElement("span")
        alert.className = "hn-editor-drawing-error"
        alert.setAttribute("role", "alert")
        alert.textContent = message
        anchor.after(alert)
        anchor.focus()
      }
      if (active.current) {
        if (active.current.target.nodeId !== nodeId) announce("请先关闭已打开的画板，再点击此处重试")
        return
      }
      const target = readDrawingTarget(editor, nodeId, createHnnNodeId())
      if ("kind" in target) {
        announce(target.message)
        return
      }
      if (!options.onOpen && options.begin?.() === false) return
      const opened: DrawingUI = { target, anchor, local: !options.onOpen, valid: true, submitting: false }
      active.current = opened
      const close = () => {
        if (active.current !== opened || opened.submitting) return
        active.current = null
        if (opened.local) {
          dialog.current?.close?.()
          callbacks.current.end?.()
          setLocal(null)
        }
        requestAnimationFrame(() => focusDrawing(editor, nodeId))
      }
      const commit = async (revision: string, data: string): Promise<NoteDrawingResult> => {
        if (active.current !== opened || !opened.valid) return drawingFailure("missing", "绘图目标已失效，请重新打开")
        if (opened.target.revision !== revision) return drawingFailure("conflict", "绘图版本已更改，请重新打开")
        if (opened.submitting) return drawingFailure("busy", "绘图正在保存")
        opened.submitting = true
        try {
          const result = await callbacks.current.submit(opened.target, data)
          if (result.kind !== "failed") opened.target = result.target
          return result
        } finally {
          opened.submitting = false
          editorTransaction()
        }
      }
      if (options.onOpen) {
        Promise.resolve().then(() => options.onOpen?.(target, { submit: commit, close })).catch(error => {
          if (active.current !== opened) return
          close()
          announce(error instanceof Error ? `${error.message}，点击画板重试` : "无法打开绘图，点击画板重试")
        })
      } else setLocal(opened)
    })
    return () => {
      active.current = null
      unregister()
      editor.off("transaction", editorTransaction)
    }
  }, [editor])

  useLayoutEffect(() => {
    if (!local || !dialog.current) return
    const element = dialog.current
    if (typeof element.showModal === "function") element.showModal()
    else element.open = true
  }, [local])

  function closeLocal() {
    const opened = active.current
    if (!opened?.local || opened.submitting || frozen || canClose?.() === false) return
    active.current = null
    dialog.current?.close?.()
    callbacks.current.end?.()
    setLocal(null)
    requestAnimationFrame(() => focusDrawing(editor, opened.target.nodeId))
  }

  if (!local) return null
  return createPortal(<dialog ref={dialog} className={`hn-editor hn-editor--${theme} hn-editor-drawing-dialog`}
    aria-label="全屏绘图" onCancel={event => { event.preventDefault(); closeLocal() }}>
    <NoteDrawingCanvas data={local.target.data} persistent={persistent} disabled={frozen} onClose={closeLocal}
      onEditState={state => { if (state.dirty) change?.() }}
      onSave={async data => {
        if (active.current !== local || !local.valid) return drawingFailure("missing", "绘图目标已失效，请重新打开")
        local.submitting = true
        try {
          const result = await callbacks.current.submit(local.target, data)
          if (result.kind !== "failed") {
            local.submitting = false
            closeLocal()
          }
          return result
        } finally { local.submitting = false }
      }} />
  </dialog>, editor.view.dom.ownerDocument.body)
}
