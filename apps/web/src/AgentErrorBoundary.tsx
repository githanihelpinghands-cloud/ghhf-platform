import React from "react";

interface Props { children: React.ReactNode; onReset?: () => void; portal?: "Member" | "GHHF"; }
interface State { error: Error | null; }

export class AgentErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error: Error): State {
    return { error };
  }
  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error("Portal render error:", error, info);
  }
  render() {
    if (this.state.error) {
      return (
        <div className="agent-error-screen">
          <div className="agent-error-card">
            <h2>{this.props.portal ?? "Agent"} Portal could not load</h2>
            <p>We couldn’t load this view. Your session is safe.</p>
            <div className="agent-error-actions">
              <button className="primary" onClick={() => { this.setState({ error: null }); this.props.onReset?.(); }}>
                Try Again
              </button>
              <button className="secondary" onClick={() => {
                if(this.props.portal === "Member") {
                  localStorage.removeItem("ghhf_member_session");
                  localStorage.removeItem("ghhf_member_token");
                  window.location.hash = "#/member/login";
                } else if(!this.props.portal) {
                  localStorage.removeItem("ghhf_agent_session");
                  localStorage.removeItem("ghhf_agent_token");
                  window.location.hash = "#/agent/login";
                }
                window.location.reload();
              }}>
                {this.props.portal === "GHHF" ? "Reload portal" : "Back to Login"}
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default AgentErrorBoundary;