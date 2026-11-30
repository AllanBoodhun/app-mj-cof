import type { FormEvent } from 'react'
import { Button } from '../../atoms/Button'
import { TextField } from '../../atoms/TextField'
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
        label="Dossier du vault"
        hint="Colle l'adresse du dossier racine dans Drive (…/folders/…) ou son identifiant."
        value={value}
        onChange={onChange}
        placeholder="https://drive.google.com/drive/folders/…"
        autoComplete="off"
        spellCheck={false}
      />
      <Button type="submit" disabled={busy || !value.trim()}>
        Ouvrir
      </Button>
    </form>
  )
}
