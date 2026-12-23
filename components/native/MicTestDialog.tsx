"use client";
import {useEffect,useRef} from "react";
import MicTest from "./MicTest";
export default function MicTestDialog({close,onComplete}:{close:()=>void;onComplete:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const d=dialog.current;d?.showModal();return()=>{if(d?.open)d.close();};},[]);
 return <dialog ref={dialog} className="mic-dialog" aria-labelledby="mic-dialog-title" onCancel={e=>{e.preventDefault();close();}}>
  <div className="mic-dialog-head"><h2 id="mic-dialog-title">Test your microphone</h2><button type="button" className="mic-close" onClick={close}>Close test</button></div>
  <MicTest onComplete={onComplete}/>
 </dialog>;
}
