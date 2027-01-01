import React,{useState} from "react";
import {createRoot} from "react-dom/client";
import {Sparkles} from "lucide-react";
import {ArrowOrb} from "../src/ArrowOrb";
import {Particles} from "./Particles";
import "./send.css";

function Demo(){
  const [slow,setSlow]=useState(false),[busy,run]=useState(true);
  return <main>
    <header><span><Sparkles size={16}/> ФАБРИКА ДАННЫХ　/　ДЕМО</span>
      <label><input type="checkbox" checked={slow} onChange={()=>setSlow(!slow)}/> Замедлить</label></header>
    <h1>Переходы между экранами</h1>
    <Particles slow={slow}/>
    <div className="sizes"><div><h2>Размер сферы</h2><button onClick={()=>run(!busy)}>{busy?"Вернуть стрелки":"Запустить все"}</button></div>
      {[34,40,44].map((d,i)=><div key={d}><button className="send" onClick={()=>run(!busy)} aria-label={"Размер "+d}><ArrowOrb busy={busy} diameter={d} slow={slow}/></button><small>{["Было","Средний","Крупный"][i]}</small></div>)}
    </div>
  </main>
}
createRoot(document.getElementById("root")).render(<Demo/>);
