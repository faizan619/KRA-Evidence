"use client";
import { useEffect, useRef } from "react";

// Horizontal scroller that opens scrolled to the right (the current weeks).
export default function ScrollEnd({ children, className = "" }) {
  const ref = useRef(null);
  useEffect(() => {
    if (ref.current) ref.current.scrollLeft = ref.current.scrollWidth;
  }, []);
  return <div ref={ref} className={`overflow-x-auto ${className}`}>{children}</div>;
}
