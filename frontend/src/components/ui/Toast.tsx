import { create } from 'zustand'
import { AnimatePresence, motion } from 'framer-motion'
import { CheckCircle2, Info, X } from 'lucide-react'

type ToastItem = { id: number; message: string; type: 'success'|'info'|'error' }
type ToastState = { items: ToastItem[]; push: (message: string, type?: ToastItem['type']) => void; remove: (id: number) => void }
export const useToast = create<ToastState>((set) => ({
  items: [],
  push: (message, type = 'success') => {
    const id = Date.now() + Math.random()
    set(s => ({ items: [...s.items, { id, message, type }] }))
    window.setTimeout(() => set(s => ({ items: s.items.filter(t => t.id !== id) })), 3200)
  },
  remove: (id) => set(s => ({ items: s.items.filter(t => t.id !== id) }))
}))
export function ToastViewport() {
  const { items, remove } = useToast()
  return <div className="toast-viewport"><AnimatePresence>{items.map(t => <motion.div key={t.id} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 24 }} className="toast">
    {t.type === 'success' ? <CheckCircle2 size={18} className="text-green-600"/> : <Info size={18}/>}<span>{t.message}</span><button onClick={() => remove(t.id)} aria-label="Dismiss"><X size={15}/></button>
  </motion.div>)}</AnimatePresence></div>
}
