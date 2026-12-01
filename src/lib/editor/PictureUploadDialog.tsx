import { Button, Dialog, Icon, Loading } from "@hamster-note/components"
import { useEffect, useLayoutEffect, useRef, useState, type DragEvent } from "react"
import { validatePictureFile, type PictureUploadInstaller } from "./pictureUpload"

export interface PictureUploadDialogProps {
  readonly installer: PictureUploadInstaller
  readonly uploadId?: string
  readonly anchor?: HTMLElement
  readonly onConfirm: (file: File) => string | null
  readonly onClose: () => void
}

function errorText(error: unknown): string {
  return error instanceof Error && error.message ? error.message : "图片上传失败"
}

export function PictureUploadDialog(props: PictureUploadDialogProps) {
  const { installer, uploadId } = props
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [validating, setValidating] = useState(false)
  const [valid, setValid] = useState(false)
  const [selectionError, setSelectionError] = useState<string | null>(null)
  const [uploadState, setUploadState] = useState(() => installer.getState())
  const [confirmError, setConfirmError] = useState<string | null>(null)
  const selectRef = useRef<HTMLButtonElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const latestClose = useRef(props.onClose)
  const hadUpload = useRef(false)
  useLayoutEffect(() => { latestClose.current = props.onClose })

  useLayoutEffect(() => {
    setUploadState(installer.getState())
    return installer.subscribe(setUploadState)
  }, [installer])

  useEffect(() => {
    let active = true
    let objectUrl: string | null = null
    setPreview(null)
    setValid(false)
    setSelectionError(null)
    setConfirmError(null)
    if (!file) {
      setValidating(false)
      return () => { active = false }
    }
    setValidating(true)
    validatePictureFile(file).then(() => {
      if (!active) return
      objectUrl = URL.createObjectURL(file)
      setPreview(objectUrl)
      setValid(true)
      setValidating(false)
    }, (error) => {
      if (!active) return
      setSelectionError(errorText(error))
      setValidating(false)
    })
    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [file])

  const uploadItem = uploadId ? uploadState.items.find((item) => item.uploadId === uploadId) : undefined
  useEffect(() => {
    if (uploadId && uploadItem) hadUpload.current = true
    if (uploadId && hadUpload.current && !uploadItem) {
      hadUpload.current = false
      latestClose.current()
    }
  }, [uploadId, uploadItem])

  useEffect(() => {
    const previous = props.anchor ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null)
    // Dialog focuses its first control on the next frame. Keep the picker as
    // the initial target while preserving the existing Tab order.
    const frame = requestAnimationFrame(() => selectRef.current?.focus())
    return () => {
      cancelAnimationFrame(frame)
      if (previous?.isConnected) previous.focus({ preventScroll: true })
    }
  }, [props.anchor])

  const choose = (next: File | undefined): void => {
    if (next && !uploadId) setFile(next)
  }

  const confirm = (): void => {
    if (!file || !valid || validating || uploadId) return
    const id = props.onConfirm(file)
    if (!id) setConfirmError("目标块已不存在或当前不可插图")
  }

  const drop = (event: DragEvent<HTMLButtonElement>): void => {
    event.preventDefault()
    choose(event.dataTransfer.files[0])
  }

  const failed = uploadItem?.status === "failed"
  return (
    <Dialog
      open
      title="插入图像"
      className="hn-picture-dialog"
      onClose={props.onClose}
      closeOnBackdrop={false}
      closeOnEsc={false}
      onKeyDownCapture={(event) => {
        if (event.key !== "Escape") return
        event.preventDefault()
        event.stopPropagation()
        props.onClose()
      }}
    >
      <Button variant="ghost" size="small" className="hn-picture-dialog__close" aria-label="关闭图像对话框" onClick={props.onClose}>
        <Icon name="close" />
      </Button>
      <Button
        {...{ ref: selectRef }}
        className="hn-picture-dialog__dropzone"
        disabled={!!uploadId}
        onClick={() => inputRef.current?.click()}
        onDragOver={(event) => event.preventDefault()}
        onDrop={drop}
      >
        {file ? file.name : "点击选择或拖入一张图片"}
      </Button>
      <input
        ref={inputRef}
        type="file"
        accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
        hidden
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          choose(event.currentTarget.files?.[0])
          event.currentTarget.value = ""
        }}
      />
      {validating && <Loading size="small" text="正在校验图片…" />}
      {preview && <img className="hn-picture-dialog__preview" src={preview} alt="图片预览" />}
      {(selectionError || confirmError) && <p className="hn-picture-dialog__error" role="alert">{selectionError ?? confirmError}</p>}
      {uploadItem && <div className="hn-picture-dialog__upload" data-status={uploadItem.status}>
        {uploadItem.status === "uploading" ? <Loading size="small" text={`上传中（第 ${uploadItem.attempt} 次尝试）…`} /> : <p className="hn-picture-dialog__error" role="alert">{errorText(uploadItem.error)}</p>}
        {failed && <Button size="small" onClick={() => installer.retry(uploadItem.uploadId)}>重试上传</Button>}
      </div>}
      <div className="hn-picture-dialog__actions">
        <Button onClick={props.onClose}>取消</Button>
        <Button variant="primary" className="hn-picture-dialog__confirm" disabled={!file || !valid || validating || !!uploadId} onClick={confirm}>确认插入</Button>
      </div>
    </Dialog>
  )
}
