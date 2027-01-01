import React from "react";
import {motion, useReducedMotion} from "motion/react";
import {LogOut} from "lucide-react";
import {Digits} from "./JobMeter";

export function Profile({user,budget,language,onExit}) {
  const reduced = useReducedMotion();
  const ru = language === "ru";
  const name = user.name || user.username || user.email || "—";
  const exit = ru ? "Выйти" : "Sign out";
  const tokens = ru ? "Использовано токенов" : "Tokens used";
  return <section className="account-card">
    <div className="account-identity">
      <span className="account-avatar" aria-hidden="true">{Array.from(name.trim())[0]?.toUpperCase()}</span>
      <div><strong title={name}>{name}</strong><span title={user.email}>{user.email || "—"}</span></div>
      <button type="button" className="profile-exit" onClick={onExit} title={exit} aria-label={exit}>
        <LogOut size={18} aria-hidden="true"/>
      </button>
    </div>
    <div className="account-quota">
      <small>{tokens}</small>
      {budget ? <motion.div initial={reduced ? false : {opacity:0,y:4}} animate={{opacity:1,y:0}} transition={{duration:.26}}>
        <div><Digits value={budget.used} locale={language}/> / <Digits value={budget.limit} locale={language}/></div>
        <div className="account-track" role="progressbar" aria-label={tokens} aria-valuenow={budget.used} aria-valuemax={budget.limit || 1}>
          <motion.div initial={reduced ? false : {scaleX:0}} animate={{scaleX:Math.min(1,budget.used/(budget.limit || 1))}}
            transition={{duration:reduced ? 0 : .5,ease:"easeOut"}}/>
        </div>
      </motion.div> : <div>—</div>}
    </div>
  </section>;
}

export function HistoryFilter({ru,section,busy,browse}) {
  const reduced = useReducedMotion();
  const labels = ru ? ["Все","Избранное","Архив"] : ["All","Favorites","Archive"];
  return <div className="generation-filter" role="group" aria-label={ru ? "Режим просмотра" : "View mode"}>
    {["history","bookmarks","archive"].map((key,i) =>
      <button type="button" key={key} aria-pressed={section===key} disabled={busy} onClick={()=>browse(key)}>
        {section===key && <motion.span layoutId="history-selection" className="filter-selection" aria-hidden="true"
          transition={reduced ? {duration:0} : {type:"spring",stiffness:450,damping:39}}/>}
        <span>{labels[i]}</span>
      </button>)}
  </div>;
}
