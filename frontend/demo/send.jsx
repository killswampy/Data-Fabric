import {Dissolve} from "./Dissolve";
import React,{useState} from "react";
import {createRoot} from "react-dom/client";
import {Sparkles} from "lucide-react";
import {ArrowOrb} from "../src/ArrowOrb";
import {Particles} from "./Particles";
import "./send.css";

function Demo(){
  const [slow,setSlow]=useState(false),[busy,run]=useState(false);
  return <main>
    <header><span><Sparkles size={16}/> ФАБРИКА ДАННЫХ　/　ДЕМО</span>
      <label><input type="checkbox" checked={slow} onChange={()=>setSlow(!slow)}/> Замедлить</label></header>
    <div className="title"><h1>Кнопка из частиц</h1><a href="http://127.0.0.1:8081/editor/" target="_blank" rel="noopener">Открыть сайт ↗</a></div>
    <div className="sizes"><div><h2>Размер сферы</h2><button onClick={()=>run(!busy)}>{busy?"Вернуть стрелки":"Запустить все"}</button></div>
      {[44,50,56].map((d,i)=><div key={d}>
        <button className={i?"send clear":"send"} onClick={()=>run(!busy)} aria-label={"Вариант "+["А","Б","В"][i]}>
          {i?<Dissolve busy={busy} diameter={d} slow={slow}/>:<ArrowOrb busy={busy} diameter={d} slow={slow}/>}
        </button>
        <small>{["А · На сайте","Б · Без фона","В · Больше"][i]}</small>
      </div>)}
    </div>
    <h2 className="transitions">Переходы между экранами</h2>
    <Particles slow={slow}/>
  </main>
}
createRoot(document.getElementById("root")).render(<Demo/>);
