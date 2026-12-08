import { useEffect, useState } from 'react'

type ToastItem = {
  id: number
  text: string
  tone?: 'default' | 'error'
}

type Listener = (item: ToastItem) => void

let nextId = 1
const listeners = new Set<Listener>()

export function toast(text: string, tone: 'default' | 'error' = 'default') {
  const item: ToastItem = { id: nextId++, text, tone }
  listeners.forEach((listener) => listener(item))
}

export function Toaster() {
  const [items, setItems] = useState<ToastItem[]>([])

  useEffect(() => {
    const onToast: Listener = (item) => {
      setItems((prev) => [...prev.slice(-2), item])
      window.setTimeout(() => {
        setItems((prev) => prev.filter((x) => x.id !== item.id))
      }, 2200)
    }
    listeners.add(onToast)
    return () => {
      listeners.delete(onToast)
    }
  }, [])

  if (items.length === 0) return null

  return (
    <div className="pd-toaster" role="status" aria-live="polite">
      {items.map((item) => (
        <div key={item.id} className={`pd-toast${item.tone === 'error' ? ' is-error' : ''}`}>
          {item.text}
        </div>
      ))}
    </div>
  )
}
