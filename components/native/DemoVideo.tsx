"use client";

import { useRef } from "react";
import "./demo.css";

export default function DemoVideo({name, title, label}: {name:string; title:string; label:string}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  return <>
    <button type="button" className="product-demo-play" onClick={() => {
      dialog.current!.showModal();
      void video.current!.play().catch(() => {}); // Native controls remain available.
    }}>▶ {label}</button>
    <dialog ref={dialog} className="product-demo" aria-label={title} onClose={() => {
      video.current!.pause();
      video.current!.currentTime = 0;
    }}>
      <div><strong>{title}</strong>
        <button type="button" onClick={() => dialog.current?.close()}>Close</button>
      </div>
      <video ref={video} playsInline controls preload="none" aria-label={title + " with English captions"}
        poster={"/demos/" + name + ".jpg"} src={"/demos/" + name + ".mp4"}>
        <track kind="captions" src={"/demos/" + name + ".en.vtt"} srcLang="en" label="English" />
      </video>
    </dialog>
  </>;
}
