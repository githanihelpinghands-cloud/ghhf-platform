import type {FormEventHandler, ReactNode} from "react";
import {X} from "lucide-react";
import {Overlay} from "./Overlay";

export function CmsDialog({title, children, actions, onClose, onSubmit, busy=false, error="", compact=false}:{
  title:string;
  children:ReactNode;
  actions?:ReactNode;
  onClose:()=>void;
  onSubmit?:FormEventHandler<HTMLFormElement>;
  busy?:boolean;
  error?:string;
  compact?:boolean;
}){
  const content=<>
    <header className="cms-dialog-header">
      <h2>{title}</h2>
      <button className="icon-button" type="button" aria-label="Close" disabled={busy} onClick={onClose}><X size={20}/></button>
    </header>
    {error&&<p className="error cms-dialog-error" role="alert">{error}</p>}
    <div className="cms-dialog-body">{children}</div>
    {actions&&<footer className="cms-dialog-footer">{actions}</footer>}
  </>;
  const className="cms-dialog-layout"+(compact?" cms-dialog-compact":"");
  return <Overlay label={title} kind="cms" busy={busy} editable={!!onSubmit} onClose={onClose}>
    {onSubmit?<form className={className} aria-label={title} onSubmit={onSubmit}>{content}</form>:<div className={className}>{content}</div>}
  </Overlay>;
}
