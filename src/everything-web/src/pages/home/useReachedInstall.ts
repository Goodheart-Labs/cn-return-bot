import { useEffect, useState } from "react";

/** Whether the reader has scrolled as far as the install section. */
export function useReachedInstall(): boolean {
  const [reached, setReached] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setReached(entry!.isIntersecting || entry!.boundingClientRect.top < 0), {
      // The section counts once its top is in the upper two thirds of the screen.
      rootMargin: "0px 0px -33% 0px",
    });
    observer.observe(document.getElementById("install")!);
    return () => observer.disconnect();
  }, []);
  return reached;
}
