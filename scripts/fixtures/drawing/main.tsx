import { createRoot } from "react-dom/client"
import { NoteDocumentProvider, NoteEditor, NoteEditorView, type HnnDocument } from "@hamster-note/notes"

const params = new URLSearchParams(location.search)
const provider = params.get("mount") === "provider"
const memory = params.has("memory")
const key = `note-drawing-${provider}-${memory}`
const nodeId = (id: number) => `123e4567-e89b-42d3-a456-42661417400${id}`
const initialDrawing = JSON.stringify({ schemaVersion: 2, strokes: [{
  schemaVersion: 2, id: "legacy", tool: "line", points: [{ x: 15, y: 23 }, { x: 20, y: 340 }],
  strokeColor: "#a53537", strokeWidth: 5
}] })
const initial: HnnDocument = { schemaVersion: 1, data: { type: "doc", content: [
  { type: "paragraph", attrs: { nodeId: nodeId(1) }, content: [{ type: "text", text: "保留的正文" }] },
  { type: "paragraph", attrs: { nodeId: nodeId(2) }, content: [{ type: "text", text: "转换后的内容可以撤销" }] },
  { type: "paragraph", attrs: { nodeId: nodeId(3) } },
  { type: "drawing", attrs: { nodeId: nodeId(4), data: initialDrawing } },
  { type: "card", attrs: { nodeId: nodeId(5), data: '{"schemaVersion":1,"cards":[]}' } }
] } }

let fail = false
window.addEventListener("drawing-fixture-fail-next-save", () => { fail = true })
const save = (snapshot: HnnDocument) => {
  if (fail) {
    fail = false
    throw new Error("夹具磁盘写入失败")
  }
  localStorage.setItem(key, JSON.stringify(snapshot))
}
const onChange = (snapshot: HnnDocument) => {
  document.documentElement.dataset["drawingSnapshot"] = JSON.stringify(snapshot)
}
const saved = localStorage.getItem(key)
const initialDocument = saved ? JSON.parse(saved) as HnnDocument : initial
const shared = { documentId: key, loadKey: 0, initialDocument, onChange }

createRoot(document.getElementById("root")!).render(provider
  ? <NoteDocumentProvider {...shared} initialHostSnapshot={{ changeId: 0, value: { title: "", summary: "" } }}
      {...(!memory ? { onSave: ({ document }: { document: HnnDocument }) => Promise.resolve().then(() => save(document)) } : {})}>
      <NoteEditorView viewId="drawing-fixture" />
    </NoteDocumentProvider>
  : <NoteEditor {...shared} {...(!memory ? { onSave: (doc: HnnDocument) => Promise.resolve().then(() => {
      save(doc)
      return { kind: "saved" as const }
    }) } : {})} />)
