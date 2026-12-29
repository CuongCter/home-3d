import { useEffect, useId, useRef, type ReactNode } from 'react'
import { useStore } from '../store'

export const closeDialog = () => useStore.setState({ dialog: null })

export function Dialog({ title, className, children }: { title: string; className: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className={className}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault()
        closeDialog()
      }}
      // Bấm ra vùng tối bên ngoài thì đóng; phần bên trong được bọc riêng nên không tính.
      onPointerDown={(e) => e.target === e.currentTarget && closeDialog()}
    >
      <div className="dialog-body">
        <header>
          <h2 id={id}>{title}</h2>
          <button className="button" onClick={closeDialog}>Đóng</button>
        </header>
        {children}
      </div>
    </dialog>
  )
}
