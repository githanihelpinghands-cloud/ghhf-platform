import React from "react";

export type FinancialActivationState={
  active:boolean;
  ready:boolean;
  checks:Record<string,boolean>;
  reactivation?:{blocked:boolean;reason:string|null};
};

export function FinancialActivationStatus({state,loading,error,onRefresh,labels={}}:{
  state:FinancialActivationState|null;loading:boolean;error:string;onRefresh:()=>void;
  labels?:Record<string,string>;
}) {
  return <section className="panel" aria-label="Financial Activation">
    <header className="panel-header"><h2>Financial Activation</h2>
      <button className="secondary" disabled={loading} onClick={onRefresh}>Refresh status</button>
    </header>
    {loading?<p role="status">Loading financial activation status...</p>:error?<p className="m05-error" role="alert">{error}</p>:state?<>
      <p role="status"><strong>Internal manual posting: {state.active?"Enabled":"Disabled"}</strong></p>
      <p>This is the current database state. Live Finance and payment gateway controls are managed separately.</p>
      <p>Qualification: {state.ready?"Checks passed":"Prerequisites pending"}. Qualification does not change the current posting state.</p>
      {state.reactivation?.blocked&&<p className="inc-notice" role="note"><strong>Reactivation is locked.</strong> {state.reactivation.reason}</p>}
      <p>Activation changes require an approved policy and implementation. This page displays status and does not change activation state.</p>
      <ul>{Object.entries(state.checks).map(([key,passed])=><li key={key}>{labels[key]||key}: {passed?"Passed":"Pending"}</li>)}</ul>
    </>:<p role="status">Financial activation status is unavailable.</p>}
    <a className="secondary" href="#/admin/financial-settings">Financial Settings</a>
  </section>;
}
