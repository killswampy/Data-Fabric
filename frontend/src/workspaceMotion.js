import {animate} from "motion/mini";

// Only animate the element that changed, even for large schemas.
export function reveal(element, kind = "row") {
  if (!element || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const drawer = kind === "drawer";
  return animate(element, {
    opacity:[drawer ? .75 : 0, 1],
    transform:[drawer ? "translateX(-100%)" : "translateY(4px)", "none"]
  }, {duration:drawer ? .22 : .17, ease:"easeOut"});
}

// Keep the panel mounted and release its height to normal layout after the reveal.
export function expandPanel(panel, from, content) {
  if (!panel || !from || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const to = panel.offsetHeight;
  if (!to) return;
  const resize = panel.animate([{height:from+"px"}, {height:to+"px"}],
    {duration:550, easing:"cubic-bezier(.22,.75,.22,1)"});
  const fade = content?.animate([{opacity:0},{opacity:1}],
    {duration:240,delay:110,fill:"backwards"});
  const cancel = () => { resize.cancel(); fade?.cancel(); };
  window.addEventListener("resize",cancel,{once:true});
  const release = () => window.removeEventListener("resize",cancel);
  resize.finished.then(release,release);
  return cancel;
}
