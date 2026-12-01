import { useId, useRef } from 'react'
import { Moon, Sparkles, Sun, X } from 'lucide-react'
import { themes } from './lib/appearance'
import './appearance.css'

type Theme = typeof themes[number]['id']

export function ThemeOptions({ theme, onChange }: { theme: Theme; onChange: (theme: Theme) => void }) {
  return <div className="theme-options" role="group" aria-label="Elegir apariencia">
    {themes.map(option => <button key={option.id} type="button" className={`theme-option theme-option--${option.id}`}
      aria-pressed={theme === option.id} onClick={() => onChange(option.id)}>
      <span className="theme-sample" aria-hidden="true"><i/><i/><i/></span>
      <strong>{option.label}</strong>
    </button>)}
  </div>
}

export function ThemeControl({ theme, onChange }: { theme: Theme; onChange: (theme: Theme) => void }) {
  const heading = useId()
  const sheet = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const Icon = theme === 'glass' ? Sparkles : theme === 'dark' ? Sun : Moon

  return <>
    <button ref={trigger} className="icon-button theme-cycle" type="button" aria-label="Cambiar tema" aria-haspopup="dialog"
      title={`Tema: ${themes.find(option => option.id === theme)?.label}`} onClick={() => sheet.current?.showModal()}><Icon aria-hidden="true"/></button>
    <dialog ref={sheet} className="theme-dialog" aria-labelledby={heading} onClose={() => trigger.current?.focus()}>
      <div className="theme-dialog-header"><h2 id={heading}>Apariencia</h2>
        <button type="button" className="icon-button" aria-label="Cerrar apariencia" onClick={() => sheet.current?.close()}><X aria-hidden="true"/></button>
      </div>
      <ThemeOptions theme={theme} onChange={next => { onChange(next); sheet.current?.close() }}/>
    </dialog>
  </>
}
