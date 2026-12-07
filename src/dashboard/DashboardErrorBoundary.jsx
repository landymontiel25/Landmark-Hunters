import { Component } from 'react';
import { leaveDashboard } from './leaveDashboard';

// Any render error on the dashboard sends the visitor to the public site.
// The public site keeps its own ErrorBoundary and recovery card.
export default class DashboardErrorBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    leaveDashboard();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}
