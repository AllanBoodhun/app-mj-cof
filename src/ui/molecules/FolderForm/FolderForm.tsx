import type { FormEvent } from 'react'
import { Button } from '../../atoms/Button'
import { TextField } from '../../atoms/TextField'
import { FOLDER_FIELD_HINT, FOLDER_FIELD_LABEL, FOLDER_FIELD_PLACEHOLDER, OPEN_FOLDER_LABEL } from '../../labels'
import styles from './FolderForm.module.scss'

export interface FolderFormProps {
  value: string
  onChange: (value: string) => void
  onSubmit: () => void
  busy?: boolean
}

export function FolderForm({ value, onChange, onSubmit, busy = false }: FolderFormProps) {
  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    if (!busy && value.trim()) onSubmit()
  }
  return (
    <form className={styles.form} onSubmit={handleSubmit}>
      <TextField
        label={FOLDER_FIELD_LABEL}
        hint={FOLDER_FIELD_HINT}
        value={value}
        onChange={onChange}
        placeholder={FOLDER_FIELD_PLACEHOLDER}
        autoComplete="off"
        spellCheck={false}
      />
      <Button type="submit" disabled={busy || !value.trim()}>
        {OPEN_FOLDER_LABEL}
      </Button>
    </form>
  )
}
