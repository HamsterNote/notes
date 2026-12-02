import type { ReactNode, Ref } from "react"
import type { HnnDocument } from "../hnn/codec"
import type { NoteDrawingOpen } from "./drawingEdit"
import type { ExternalLinkActivate, HostCandidateProvider, HostReferenceActivate, HostReferenceLookup, HostReferenceResolve, InitialLoadErrorHandler, PictureResolveHandler, PictureUploadHandler } from "./types"

export type DraftKind = "card" | "drawing"
export type DraftPhase = "none" | "editing" | "validating" | "invalid"
export type PublicDraftState =
  | { phase: "none" }
  | { phase: Exclude<DraftPhase, "none">; draftId: string; kind: DraftKind; ownerViewId: string; changed: boolean }
export type NoteStateLifecycle = "validating" | "ready" | "load-error" | "disposed"
export type EncodingState = "valid" | "error"
export type ActiveIdentity = { documentId: string; loadKey: string | number; sessionId: string }
export type SaveState = "clean" | "dirty" | "pending" | "blocked" | "failure"
export type NotePublicState = {
  lifecycle: NoteStateLifecycle
  identity: ActiveIdentity | null
  encoding: EncodingState
  dirty: { body: boolean; host: boolean }
  save: SaveState
  inputFrozen: boolean
  undoPolicy: "shared"
  draft: PublicDraftState
  views: Array<{ viewId: string; owner: boolean; canDetach: boolean }>
  error?: unknown
}
export type HostMetadataSnapshot = { changeId: number; value: { title: string; summary: string } }
export type SaveReason = "autosave" | "editor-button" | "host-save" | "host-close" | "host-retry" | "load-switch"
export type SavePayload = { document: HnnDocument; hostSnapshot: HostMetadataSnapshot }
export type SaveContext = { identity: ActiveIdentity; operationId: string; reason: SaveReason; signal: AbortSignal }
export type OnSave = (payload: SavePayload, context: SaveContext) => Promise<void>
export type SaveTerminal =
  | { kind: "saved"; sessionId: string; operationId: string; writesCompleted?: number }
  | { kind: "clean"; sessionId: string }
  | { kind: "blocked"; sessionId: string | null; cause: "encoding-error" | "draft-open" }
  | { kind: "failure"; sessionId: string | null; operationId: string; error: unknown }
  | { kind: "noop"; sessionId: string | null; cause: "not-ready" | "stale" }
  | { kind: "abort"; sessionId: string | null; cause: "disposed" | "replaced" }
export type SavePending = { kind: "pending"; sessionId: string; operationId: string; completion: Promise<SaveTerminal> }
export type RequestSaveResult = SaveTerminal | SavePending
export type AcquireFreeze = { expectedSessionId: string; requestId: string }
export type ReleaseFreeze = AcquireFreeze & { leaseId: string }
export type FreezeOutcome = { identity: ActiveIdentity | null; requestId: string } & (
  | { kind: "applied"; action: "acquired"; leaseId: string; inputFrozen: true }
  | { kind: "applied"; action: "released"; leaseId: string; inputFrozen: boolean }
  | { kind: "noop"; reason: "already-owned"; leaseId: string; inputFrozen: true }
  | { kind: "noop"; reason: "not-ready" | "stale" | "stale-lease" | "request-ended" }
  | { kind: "abort"; reason: "disposed" }
  | { kind: "failure"; reason: "composition-commit" | "pending-edit" | "invalid-request" | "other"; error: unknown }
)
export type UpdateHostSnapshotResult = { sessionId: string | null } & (
  | { kind: "accepted"; changeId: number }
  | { kind: "noop"; reason: "stale" | "unchanged" }
  | { kind: "blocked"; reason: "input-frozen" | "not-ready" }
  | { kind: "failure"; reason: "invalid-snapshot" | "non-monotonic-change-id" }
)
export type DetachViewResult = { sessionId: string | null } & (
  | { kind: "allowed" }
  | { kind: "blocked"; reason: "draft-owner" }
  | { kind: "noop"; reason: "unknown-view" | "not-ready" | "stale" }
)
export type ReferenceInvalidationScope =
  | { kind: "reference"; reference: HostReferenceLookup }
  | { kind: "document" }
export type ReferenceInvalidationResult = { sessionId: string | null } & (
  | { kind: "accepted" }
  | { kind: "noop"; reason: "stale" | "not-ready" }
  | { kind: "abort"; reason: "disposed" }
  | { kind: "failure"; reason: "invalid-scope" }
)
/** 正文操作只能作用于调用者仍拥有的会话；拒绝时零事务。 */
export type DocumentEditResult = Readonly<{ sessionId: string; kind: "applied" | "noop" | "rejected"; reason?: string }>
export type PictureReferenceReplacement = Readonly<{ nodeId: string; expectedSrc: string; src: string }>

export interface NoteDocumentController {
  replacePictureReferences?(input: Readonly<{ expectedSessionId: string; replacements: readonly PictureReferenceReplacement[] }>): DocumentEditResult
  applyHostDocument?(input: Readonly<{ expectedSessionId: string; document: unknown }>): DocumentEditResult

  getState(): NotePublicState
  subscribe(listener: (state: NotePublicState) => void): () => void
  updateHostSnapshot(snapshot: HostMetadataSnapshot, options: { expectedSessionId: string }): UpdateHostSnapshotResult
  requestSave(input: { reason: SaveReason; expectedSessionId: string }): RequestSaveResult
  setInputFrozen(frozen: true, options: AcquireFreeze): Promise<FreezeOutcome>
  setInputFrozen(frozen: false, options: ReleaseFreeze): Promise<FreezeOutcome>
  canDetachView(viewId: string, options: { expectedSessionId: string }): DetachViewResult
  /** Always present on 3.1.2 controllers; optional for older structural adapters. */
  invalidateReferences?(input: { expectedSessionId: string; scope: ReferenceInvalidationScope }): ReferenceInvalidationResult
}
export type NoteDocumentProviderProps = {
  /** 宿主选择共享历史时，按钮和快捷键都交给同一个权威历史，不回退本地历史。 */
  onHistoryRequest?: (direction: "undo" | "redo", identity: ActiveIdentity) => boolean

  documentId: string
  loadKey: string | number
  initialDocument: unknown
  initialHostSnapshot: HostMetadataSnapshot
  onSave?: OnSave
  onDrawingOpen?: NoteDrawingOpen
  onChange(document: HnnDocument, identity: ActiveIdentity): void
  controllerRef?: Ref<NoteDocumentController>
  onReferenceCandidates?: HostCandidateProvider
  onReferenceResolve?: HostReferenceResolve
  onReferenceActivate?: HostReferenceActivate
  onExternalLinkActivate?: ExternalLinkActivate
  onPictureUpload?: PictureUploadHandler
  onPictureResolve?: PictureResolveHandler
  onInitialLoadError?: InitialLoadErrorHandler
  children: ReactNode
}
/** Host-injected file metadata; keys stay canonical storage identities, never display names. */
export type NoteToolbarFile = Readonly<{
  key: string
  storageId: string
  path: string
  displayName: string
  resolvedFormat: string
}>
export type NoteFileRequest = Readonly<{ fileKey: string; paneId: string; requestId: string }>
export type NoteFileRequestResult =
  | { status: "success" }
  | { status: "cancelled" }
  | { status: "failed"; message: string }
export type NotePaneInsets = Readonly<{ top: number; bottom: number; left: number; right: number }>
/** Host-resolved pane geometry; every value is a non-negative CSS pixel value. */
export type NotePaneToolbarLayout = Readonly<{
  edge: "top" | "bottom"
  insets: NotePaneInsets
  /** Effective top obstruction from the pane origin; overlaps safe top, do not add. */
  headerContentInset: number
  /** Optional visible pane rectangle in viewport coordinates. */
  bounds?: Readonly<{ left: number; top: number; width: number; height: number }>
}>
export type NoteEditorViewProps = {
  viewId: string
  theme?: "light" | "dark"
  /** Omit to keep the legacy single-pane controls without a file entry. */
  files?: readonly NoteToolbarFile[]
  currentFileKey?: string
  paneId?: string
  busy?: boolean
  onSelectFile?: (request: NoteFileRequest) => Promise<NoteFileRequestResult>
  onRequestRemove?: (request: NoteFileRequest) => Promise<NoteFileRequestResult>
  /** Omit for legacy inline controls; provided layout switches to the per-pane floating bar. */
  layout?: NotePaneToolbarLayout
}
