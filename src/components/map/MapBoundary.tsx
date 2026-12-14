"use client";

import { Component, type ReactNode } from "react";

const MAX_RETRIES = 3;
const RETRY_WINDOW_MS = 10_000;

interface Props {
  /** Told about every failure, so the app can switch away from a broken map provider. */
  onError: (error: unknown) => void;
  children: ReactNode;
}

interface State {
  failed: boolean;
}

/**
 * Keeps a map failure from taking the whole app down. A rejected Google Maps
 * key makes the Google SDK throw while its markers are being removed; without
 * this, that error reaches the root and the page goes blank. After a failure
 * the children are mounted again, which by then is the built-in radar map.
 */
export default class MapBoundary extends Component<Props, State> {
  state: State = { failed: false };

  private retryTimes: number[] = [];
  private retryTimer: ReturnType<typeof setTimeout> | null = null;

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    // One commit can report an error per marker, so the first report covers them all.
    if (this.retryTimer) return;
    console.warn("Map layer failed; restarting it.", error);
    this.props.onError(error);

    const now = Date.now();
    this.retryTimes = this.retryTimes.filter((time) => now - time < RETRY_WINDOW_MS);
    if (this.retryTimes.length >= MAX_RETRIES) return;
    this.retryTimes.push(now);
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      this.setState({ failed: false });
    }, 0);
  }

  componentWillUnmount() {
    if (this.retryTimer) clearTimeout(this.retryTimer);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="absolute inset-0 grid place-items-center bg-bg px-6 text-center">
        <p className="max-w-xs text-sm text-ink-dim">
          The map could not be drawn. The store list still works; reload the page to try the map
          again.
        </p>
      </div>
    );
  }
}
