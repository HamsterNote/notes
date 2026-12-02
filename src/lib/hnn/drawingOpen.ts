import type { Editor } from "@tiptap/core"

type OpenDrawing = (nodeId: string, anchor: HTMLButtonElement) => void
const handlers = new WeakMap<Editor, OpenDrawing>()

export function registerDrawingOpen(editor: Editor, open: OpenDrawing): () => void {
  handlers.set(editor, open)
  return () => {
    if (handlers.get(editor) === open) handlers.delete(editor)
  }
}

export function requestDrawingOpen(editor: Editor, nodeId: string, anchor: HTMLButtonElement): void {
  if (editor.view.editable) handlers.get(editor)?.(nodeId, anchor)
}
