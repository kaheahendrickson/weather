import { ExclamationTriangleIcon } from '@heroicons/react/20/solid'

interface Props {
  tone: 'warning' | 'danger'
  title: string
  message: string
  onRetry?: () => void
  retrying?: boolean
}

export function Notice({ tone, title, message, onRetry, retrying = false }: Props) {
  return (
    <div className={`alert is-${tone}`} role="alert">
      <ExclamationTriangleIcon className="icon" />
      <div className="alert-body">
        <p className="strong">{title}</p>
        <p>{message}</p>
        {onRetry && (
          <p>
            <button type="button" className="link" onClick={onRetry} disabled={retrying}>
              {retrying ? 'Trying again…' : 'Try again'}
            </button>
          </p>
        )}
      </div>
    </div>
  )
}
