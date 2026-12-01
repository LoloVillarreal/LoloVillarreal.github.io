import { useId } from 'react'
import { Check } from 'lucide-react'
import './preference-switch.css'

export function PreferenceSwitch({ label, checked, onChange, description, disabled }: {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
  description?: string
  disabled?: boolean
}) {
  const descriptionId = useId()

  return <label className="preference-switch">
    <span className="preference-switch-copy">
      <strong>{label}</strong>
      {description && <small id={descriptionId} role="status">{description}</small>}
    </span>
    <span className="preference-switch-control">
      <input type="checkbox" aria-label={label} aria-describedby={description ? descriptionId : undefined}
        checked={checked} disabled={disabled} onChange={event => onChange(event.currentTarget.checked)}/>
      <span className="preference-switch-track" aria-hidden="true">
        <span className="preference-switch-thumb"><Check size={12} strokeWidth={2.75}/></span>
      </span>
    </span>
  </label>
}
