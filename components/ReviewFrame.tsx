"use client";

import { useEffect, useRef, useState } from "react";

/**
 * The review page in a frame (its styles stay separate), grown to its full
 * height so the main window scrolls rather than a box inside it.
 */
export function ReviewFrame({ src, title }: { src: string; title: string }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(900);
  useEffect(() => {
    const frame = ref.current;
    if (!frame) return;
    let observer: ResizeObserver | undefined;
    const fit = () => {
      const doc = frame.contentDocument;
      if (doc?.body) setHeight(Math.ceil(doc.documentElement.scrollHeight));
    };
    const onLoad = () => {
      fit();
      const doc = frame.contentDocument;
      if (!doc?.body) return;
      observer?.disconnect();
      observer = new ResizeObserver(fit);
      observer.observe(doc.body);
    };
    frame.addEventListener("load", onLoad);
    if (frame.contentDocument?.readyState === "complete") onLoad();
    return () => {
      frame.removeEventListener("load", onLoad);
      observer?.disconnect();
    };
  }, [src]);
  return <iframe ref={ref} src={src} title={title} className="review-frame" scrolling="no" style={{ height }} />;
}
