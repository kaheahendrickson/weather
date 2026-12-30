import { Component, type ReactNode } from 'react'

interface Props {
  /** Shown instead of the children when they can't be drawn. */
  fallback: ReactNode
  /** What the children draw. When it changes, they get another try. */
  data?: unknown
  children: ReactNode
}

/** Keeps an error while drawing from taking down the rest of the page. */
export class ErrorBoundary extends Component<Props, { broken: boolean }> {
  state = { broken: false }

  static getDerivedStateFromError = () => ({ broken: true })

  componentDidUpdate(before: Props, { broken }: { broken: boolean }) {
    // Only when it was already broken, or data that has just failed would be drawn twice.
    if (broken && this.state.broken && before.data !== this.props.data) {
      this.setState({ broken: false })
    }
  }

  render() {
    return this.state.broken ? this.props.fallback : this.props.children
  }
}
