import { ExclamationCircleIcon } from '@heroicons/react/16/solid'
import { useRef, useState, type FormEvent } from 'react'
import { errorMessage } from './format'

interface OwnerSignInProps {
  isOwner: boolean
  onSignIn: (password: string) => Promise<void>
  onSignOut: () => void
}

/** A quiet link in the footer, for the one person who can change the featured cities. */
export function OwnerSignIn({ isOwner, onSignIn, onSignOut }: OwnerSignInProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    if (!password) return setError('Enter the password.')
    setBusy(true)
    setError(null)
    try {
      await onSignIn(password)
      dialog.current?.close()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  if (isOwner) {
    return (
      <button type="button" className="link" onClick={onSignOut}>
        Sign out
      </button>
    )
  }
  return (
    <>
      <button type="button" className="link" onClick={() => dialog.current?.showModal()}>
        Owner sign-in
      </button>
      <dialog
        ref={dialog}
        className="dialog w-dialog"
        aria-labelledby="owner-title"
        onClose={() => {
          setPassword('')
          setError(null)
        }}
      >
        <form onSubmit={submit}>
          <h2 className="dialog-title" id="owner-title">
            Owner sign-in
          </h2>
          <p className="dialog-body">For changing the featured cities that everyone sees.</p>
          <div className="dialog-fields">
            <div className="field">
              <label className="field-label" htmlFor="owner-password">
                Password
              </label>
              <input
                id="owner-password"
                className="input"
                type="password"
                autoComplete="current-password"
                value={password}
                aria-invalid={error !== null}
                aria-describedby={error ? 'owner-error' : undefined}
                onChange={(event) => {
                  setPassword(event.target.value)
                  setError(null)
                }}
              />
              {error && (
                <p className="field-error" id="owner-error" role="alert">
                  <ExclamationCircleIcon className="icon icon-sm" />
                  <span>{error}</span>
                </p>
              )}
            </div>
          </div>
          <div className="dialog-actions">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => dialog.current?.close()}
            >
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? 'Signing in' : 'Sign in'}
            </button>
          </div>
        </form>
      </dialog>
    </>
  )
}
