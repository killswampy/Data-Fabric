import React, {useEffect, useRef, useState} from "react";

function blank(title) {
  return {id: crypto.randomUUID?.() || Array.from(crypto.getRandomValues(new Uint8Array(16)),
    b=>b.toString(16).padStart(2,"0")).join("").replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/,"$1-$2-$3-$4-$5"), revision: 0, title, saved: "", name: ""};
}

export function useProject(api, key, yaml, ru) {
  const fallback = ru ? "Новая схема" : "New schema";
  const [project, setProject] = useState(() => {
    try {
      const current = JSON.parse(sessionStorage.getItem(key + ".info"));
      if (yaml && current?.id) return {...current, saved: current.clean ? yaml : "", name: current.title};
    } catch {}
    return blank(fallback);
  });
  const [title, rename] = useState(project.title);
  const [error, fail] = useState("");
  const ref = useRef(project);
  const [version, tick] = useState(0);
  const dirty = !!yaml.trim() && (project.saved !== yaml || project.name !== title.trim());
  function open(next = {}) {
    const current = blank(next.title || fallback);
    if (next.state === "draft") Object.assign(current, {
      id: next.id, revision: next.revision, saved: next.yaml, name: next.title
    });
    ref.current = current;
    setProject(current);
    rename(current.title);
    fail("");
  }
  async function flush() {
    if (!yaml.trim()) return;
    if (!title.trim()) throw Error(ru ? "Укажите название схемы" : "Enter a schema name");
    while (project.pending) await project.pending;
    if (project.saved === yaml && project.name === title.trim()) return;
    project.pending = api("drafts/" + project.id + "/", {yaml, title, revision: project.revision})
      .then(result => {
        Object.assign(project, {saved: yaml, name: title.trim(), revision: result.revision});
        if (ref.current === project) { fail(""); tick(n => n+1); }
      }).finally(() => { project.pending = null; });
    await project.pending;
  }
  useEffect(() => {
    try {
      sessionStorage.setItem(key + ".info", JSON.stringify({id:project.id, revision:project.revision, title, clean:!dirty}));
    } catch {}
    if (!dirty) return;
    const timer = setTimeout(() => flush().catch(e => {
      if (ref.current === project) fail(e.message);
    }), 950);
    const warn = e => {e.preventDefault(); e.returnValue = "";};
    window.addEventListener("beforeunload", warn);
    return () => {clearTimeout(timer); window.removeEventListener("beforeunload", warn);};
  }, [project, yaml, title, version, dirty, key]);
  const status = error || (dirty ? (ru ? "Сохранение…" : "Saving…") : (ru ? "✓ Сохранено" : "✓ Saved"));
  return {title, rename, open, flush, status, error, retry:()=>{fail("");tick(n=>n+1);}};
}

export function Preferences({ru, close}) {
  const modal = useRef(null);
  const [theme, setTheme] = useState(document.documentElement.dataset.theme || "light");
  const [dense, setDense] = useState(document.documentElement.dataset.dense === "yes");
  useEffect(()=>{modal.current.showModal();},[]);
  useEffect(()=>{
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.dense = dense ? "yes" : "no";
    try { localStorage.setItem("fabric.design",JSON.stringify({theme,dense})); } catch {}
  },[theme,dense]);
  return <dialog ref={modal} className="df-settings" onCancel={close}>
    <h2>{ru?"Настройки":"Settings"}</h2>
    <label><input type="checkbox" checked={theme==="dark"} onChange={e=>setTheme(e.target.checked?"dark":"light")}/> {ru?"Тёмная тема":"Dark theme"}</label>
    <label><input type="checkbox" checked={dense} onChange={e=>setDense(e.target.checked)}/> {ru?"Компактные строки":"Compact rows"}</label>
    <button onClick={close}>{ru?"Готово":"Done"}</button>
  </dialog>;
}

try {
  const design = JSON.parse(localStorage.getItem("fabric.design"));
  if(design?.theme==="dark") document.documentElement.dataset.theme="dark";
  if(design?.dense) document.documentElement.dataset.dense="yes";
} catch {}
