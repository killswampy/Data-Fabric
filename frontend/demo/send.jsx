import {Particles} from "./Particles";
import React,{useEffect,useRef,useState} from "react";
import {createRoot} from "react-dom/client";
import {RotateCcw,Sparkles} from "lucide-react";
import {ArrowOrb} from "../src/ArrowOrb";
import "./send.css";

function Demo(){
  const [busy,setBusy]=useState(false),[slow,setSlow]=useState(false);
  const timer=useRef();
  useEffect(()=>()=>clearTimeout(timer.current),[]);
  function play(e){
    e.preventDefault();
    if(busy)return;
    setBusy(true);
    timer.current=setTimeout(()=>setBusy(false),slow?7600:5300);
  }
  return <main>
    <div className="brand"><Sparkles size={16}/> ФАБРИКА ДАННЫХ <span>/</span> ДЕМО</div>
    <h1>Цвет и движение</h1>
    <p>Обе стрелки запускают один и тот же переход. Сравните контраст на двух фонах.</p>
    <nav><div>{['Обычно','Замедленно'].map((t,i)=><button key={t} aria-pressed={slow===!!i} disabled={busy} onClick={()=>setSlow(!!i)}>{t}</button>)}</div>
    <button className="play" disabled={busy} onClick={play}><RotateCcw size={15}/>Повторить</button></nav>
    {[false,true].map(compact=><section key={String(compact)} className="design">
      <header><strong>{compact?'Графитовый':'Голубой · на сайте'}</strong><small>{compact?'35':'42'} px</small></header>
      <form onSubmit={play} className={compact?'strip':''}>
        {compact && <Sparkles color="#5372dc" size={18}/>}
        <textarea aria-label={compact?'Правка':'Запрос'} rows={compact?1:2} readOnly={busy}
          defaultValue={compact?'Добавь поле с датой публикации':'Создай таблицу новостей Екатеринбурга'}
          onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey)play(e)}}/>
        <footer>
          <span role="status">{busy?'Думаю…':compact?'':'Enter ↵'}</span>
          <button aria-label={compact?'Отправить правку':'Отправить запрос'} disabled={busy} className="send">
            <ArrowOrb busy={busy} compact={compact} slow={slow}/>
          </button>
        </footer>
      </form>
    </section>)}
    <Particles slow={slow}/>
    <small>Демо работает локально и не расходует токены.</small>
  </main>
}
createRoot(document.getElementById("root")).render(<Demo/>);
