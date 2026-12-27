import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'

export default function Drawer({
  title,
  open,
  onClose,
  children,
  busy = false,
}) {
  const dialog = useRef(null)

  useEffect(() => {
    const element = dialog.current

    if (!element) return

    if (open && !element.open) {
      element.showModal()
    } else if (!open && element.open) {
      element.close()
    }
  }, [open])

  return (
    <dialog
      ref={dialog}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()

        if (!busy) onClose()
      }}
      className="fixed inset-y-0 right-0 left-auto m-0 h-full max-h-none w-full max-w-xl border-0 bg-white p-0 shadow-2xl backdrop:bg-black/40"
    >

      <header className="sticky top-0 z-10 flex items-center justify-between border-b bg-white p-5">

        <h2 className="text-xl font-bold">
          {title}
        </h2>

        <button
          type="button"
          disabled={busy}
          aria-label="Close drawer"
          onClick={onClose}
          className="rounded-lg p-2 hover:bg-slate-100 disabled:opacity-40"
        >
          <X size={23} />
        </button>

      </header>

      <div className="p-5">
        {children}
      </div>

    </dialog>
  )
}