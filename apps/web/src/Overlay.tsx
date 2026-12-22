import {useLayoutEffect,useRef,type ReactNode,type RefObject} from "react";
import {createPortal} from "react-dom";

let locks=0;
let unlockPage=()=>{};

export function useViewportDialog(ref:RefObject<HTMLDialogElement|null>,active=true){
  useLayoutEffect(()=>{
    const node=ref.current;
    if(!node||!active)return;
    const focus=document.activeElement;
    const workspace=document.querySelector<HTMLElement>(".main-workspace");
    const scroll=workspace?.scrollTop;
    node.showModal();
    if(locks++===0){
      const root=document.documentElement;
      const overflow=root.style.overflow;
      const gutter=root.style.scrollbarGutter;
      root.style.scrollbarGutter="stable";
      root.style.overflow="hidden";
      root.classList.add("viewport-dialog-open");
      unlockPage=()=>{
        root.style.overflow=overflow;
        root.style.scrollbarGutter=gutter;
        root.classList.remove("viewport-dialog-open");
      };
    }
    return ()=>{
      if(node.open)node.close();
      if(--locks===0)unlockPage();
      if(workspace?.isConnected&&scroll!==undefined)workspace.scrollTop=scroll;
      if(focus instanceof HTMLElement&&focus.isConnected)focus.focus({preventScroll:true});
    };
  },[ref,active]);
}

export function Overlay({children,onClose,label,kind="drawer",busy=false,editable=true}:{
  children:ReactNode;onClose:()=>void;label:string;kind?:"drawer"|"modal"|"cms";busy?:boolean;editable?:boolean;
}){
  const dialog=useRef<HTMLDialogElement>(null);
  const dirty=useRef(false);
  useViewportDialog(dialog);
  function mayClose(){
    return !busy&&(!editable||!dirty.current||window.confirm("Discard your unsaved changes?"));
  }
  function dismiss(){
    const node=dialog.current;
    if(!node||node.dataset.closing)return;
    if(kind!=="cms"||matchMedia("(prefers-reduced-motion: reduce)").matches){onClose();return;}
    node.dataset.closing="true";
    window.setTimeout(()=>{if(node.isConnected)onClose();},130);
  }
  return createPortal(<dialog ref={dialog} className={"shared-overlay shared-overlay-"+kind}
    aria-label={label} onCancel={event=>{event.preventDefault();if(mayClose())dismiss();}}
    onClick={event=>{if(event.target===event.currentTarget&&kind!=="drawer"&&mayClose())dismiss();}}
    onKeyDown={event=>{
      if(kind!=="cms"||event.key!=="Tab"||event.defaultPrevented)return;
      const focusable=Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
        "a[href],button:not(:disabled),input:not(:disabled):not([type=hidden]),textarea:not(:disabled),select:not(:disabled),summary,iframe,[tabindex]:not([tabindex='-1'])"
      )).filter(element=>element.getClientRects().length>0&&element.tabIndex>=0);
      const first=focusable[0],last=focusable.at(-1);
      if(event.shiftKey&&document.activeElement===first&&last){event.preventDefault();last.focus();}
      if(!event.shiftKey&&document.activeElement===last&&first){event.preventDefault();first.focus();}
    }}
    onChangeCapture={()=>{if(editable)dirty.current=true;}}
    onClickCapture={event=>{
      if(!(event.target instanceof Element))return;
      const button=event.target.closest("button");
      const closeLabel=button?.getAttribute("aria-label")??button?.textContent?.trim()??"";
      if(kind==="cms"){
        if(button&&/^(close|cancel|close drawer)$/i.test(closeLabel)){
          event.preventDefault();event.stopPropagation();
          if(mayClose())dismiss();
        }
        return;
      }
      if(button&&(/^(close|cancel)(\s(form|drawer|preview|search))?$/i.test(closeLabel)||button.classList.contains("icon-button")&&!closeLabel)
          &&!mayClose()){
        event.preventDefault();event.stopPropagation();
      }
    }}>
    {children}
  </dialog>,document.body);
}
