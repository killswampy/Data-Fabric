import {animate} from "motion/mini";

// Only animate the element that changed, even for large schemas.
export function reveal(element, kind = "row") {
  if (!element || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  if (kind === "favorite") {
    return animate(element, {transform:["scale(1)", "scale(1.18)", "scale(1)"]},
      {duration:.24, ease:"easeOut"});
  }
  const drawer = kind === "drawer";
  return animate(element, {
    opacity:[drawer ? .75 : 0, 1],
    transform:[drawer ? "translateX(-100%)" : "translateY(4px)", "none"]
  }, {duration:drawer ? .22 : .17, ease:"easeOut"});
}
