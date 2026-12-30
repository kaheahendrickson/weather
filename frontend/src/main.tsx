import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App, { BrokenPage } from './App'
import { ErrorBoundary } from './ErrorBoundary'
// Order matters: tokens, then the components that read them, then app layout.
import './groundwork/starter/tokens.css'
import './groundwork/components/bundle.css'
import './styles.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary fallback={<BrokenPage />}>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
