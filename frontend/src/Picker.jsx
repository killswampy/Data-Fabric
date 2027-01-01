import React, {Children, useId, useRef} from "react";

// A native popover escapes scrollable panels and stays inside modal dialogs.
// Run the selected action directly from the click so file dialogs retain user activation.
export default function Picker({children, prefix, icon, value, onChange, disabled, className="", "aria-label":label}) {
  const id=useId();
  const trigger=useRef(null);
  const panel=useRef(null);
  const choices=Children.toArray(children).map(child=>({
    text:child.props.children,
    value:String(child.props.value ?? child.props.children),
    disabled:child.props.disabled
  }));
  const current=choices.find(item=>item.value===String(value));
  function close(){
    panel.current.hidePopover();
    trigger.current.focus({preventScroll:true});
  }
  function toggle(){
    const popup=panel.current;
    if(popup.matches(":popover-open")) return close();
    popup.showPopover();
    const rect=trigger.current.getBoundingClientRect();
    const below=innerHeight-rect.bottom;
    const above=rect.top;
    popup.style.minWidth=Math.min(rect.width,innerWidth-24)+"px";
    popup.style.maxHeight=Math.min(320,Math.max(above,below)-16)+"px";
    popup.style.left=Math.max(8,Math.min(rect.left,innerWidth-popup.offsetWidth-8))+"px";
    popup.style.top=(below>=popup.offsetHeight+12 || below>=above ? rect.bottom+5 : rect.top-popup.offsetHeight-5)+"px";
    const option=popup.querySelector('[aria-selected=true]') || popup.querySelector("button");
    option?.focus({preventScroll:true});
    if(option)popup.scrollTop=Math.max(0,option.offsetTop-popup.clientHeight/2);
  }
  if(typeof HTMLElement.prototype.showPopover!=="function"){
    return <select className={className} aria-label={label} disabled={disabled} value={value} onChange={onChange}>{children}</select>;
  }
  return <span className={"picker "+className}>
    <button type="button" className="picker-toggle" ref={trigger} disabled={disabled}
      aria-haspopup="listbox" aria-label={label} aria-controls={id} aria-expanded="false"
      onClick={toggle} onKeyDown={e=>{if(["ArrowDown","ArrowUp"].includes(e.key)){e.preventDefault();toggle();}}}>
      {icon ?? <>
        {prefix}<span>{current?.text ?? value}</span>
        <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 6l5 5 5-5" stroke="currentColor" strokeWidth="1.7" fill="none" strokeLinecap="round"/></svg>
      </>}
    </button>
    <span ref={panel} id={id} popover="auto" role="listbox" aria-label={label} className="picker-menu"
      onToggle={e=>trigger.current?.setAttribute("aria-expanded",String(e.newState==="open"))}
      onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))e.currentTarget.hidePopover();}}
      onKeyDown={e=>{
        if(e.key==="Escape"){e.preventDefault();close();return;}
        const buttons=Array.from(panel.current.querySelectorAll("button"));
        const index=buttons.indexOf(e.target);
        const next={ArrowDown:index+1,ArrowUp:index-1,Home:0,End:buttons.length-1}[e.key];
        if(next!==undefined){e.preventDefault();buttons[(next+buttons.length)%buttons.length]?.focus();}
      }}>
      {choices.filter(item=>!item.disabled).map(item=>
        <button key={item.value} data-value={item.value} type="button" role="option" aria-selected={item===current} tabIndex={-1}
          onClick={()=>{close();onChange({target:{value:item.value}});}}>{item.text}</button>)}
    </span>
  </span>;
}
