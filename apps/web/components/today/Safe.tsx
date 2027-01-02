import { Component, type ReactNode } from "react";
import { Button } from "../flow/ui";

/** One list that cannot be shown says so in its own place. The rest of the page stays. */
export class Safe extends Component<{ what: string; children: ReactNode }, { broken: boolean }> {
  state = { broken: false };
  static getDerivedStateFromError() {
    return { broken: true };
  }
  render() {
    if (!this.state.broken) return this.props.children;
    return (
      <div role="alert" className="line">
        <span className="grow">Could not show {this.props.what}. The rest is here.</span>
        <Button onClick={() => this.setState({ broken: false })}>Try again</Button>
      </div>
    );
  }
}
