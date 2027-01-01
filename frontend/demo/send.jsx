import {Dissolve} from "../src/Dissolve";
import React,{useState} from "react";
import {createRoot} from "react-dom/client";
import {Sparkles} from "lucide-react";
import {ArrowOrb} from "../src/ArrowOrb";

import "./send.css";

function Demo(){
  const [slow,setSlow]=useState(false),[busy,run]=useState(false);
  const [size,select]=useState(56);
  const [prompt,edit]=useState("Создай базу данных книжного магазина с авторами, книгами и заказами.");
  return <main>
    <header><span><Sparkles size={16}/> ФАБРИКА ДАННЫХ　/　ДЕМО</span>
      <label><input type="checkbox" checked={slow} onChange={()=>setSlow(!slow)}/> Замедлить</label></header>
    <div className="title"><h1>Кнопка из частиц</h1><a href="http://127.0.0.1:8081/editor/" target="_blank" rel="noopener">Открыть сайт ↗</a></div>
    <div className="sizes"><div><h2>Размер сферы</h2><button onClick={()=>run(!busy)}>{busy?"Вернуть стрелки":"Запустить все"}</button></div>
      {[44,50,56].map((d,i)=><div key={d}>
        <button className={i?"send clear":"send"} onClick={()=>run(!busy)} aria-label={"Вариант "+["А","Б","В"][i]}>
          {i?<Dissolve busy={busy} diameter={d} slow={slow}/>:<ArrowOrb busy={busy} diameter={d} slow={slow}/>}
        </button>
        <small>{["А · С фоном","Б · Без фона","В · На сайте"][i]}</small>
      </div>)}
    </div>
    <section className="chat">
      <h2>Какую базу данных создадим?</h2>
      <p>Опишите задачу и нужные поля. Схему можно будет отредактировать.</p>
      <form className="input" onSubmit={e=>{e.preventDefault();run(!busy)}}>
        <textarea aria-label="Запрос" value={prompt} onChange={e=>edit(e.target.value)} rows={3}
          onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();e.currentTarget.form.requestSubmit()}}}/>
        <footer><small role="status">{busy?"Думаю…":"Enter ↵ · Shift + Enter для новой строки"}</small>
          <button className="send clear" aria-label={busy?"Вернуть стрелку":"Показать загрузку"}>
            <Dissolve busy={busy} diameter={size} slow={slow}/>
          </button>
        </footer>
      </form>
      <nav aria-label="Размер шара в чате">{[50,56].map(d=><button key={d} aria-pressed={size===d} onClick={()=>select(d)}>{d} px</button>)}</nav>
      <small>Нажмите на стрелку для запуска и ещё раз для возврата. Запрос не отправляется.</small>
    </section>
  </main>
}
createRoot(document.getElementById("root")).render(<Demo/>);
