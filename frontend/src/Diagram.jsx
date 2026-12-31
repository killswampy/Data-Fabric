import React, {memo, useMemo, useState} from "react";
import {Background, Controls, Handle, MarkerType, MiniMap, Position, ReactFlow,
  ReactFlowProvider, useReactFlow} from "@xyflow/react";
import dagre from "@dagrejs/dagre";
import "@xyflow/react/dist/style.css";

const WIDTH = 254, HEADER = 44, ROW = 32;
const fitOptions = {padding: 0.18, maxZoom: 1.15, minZoom: 0.02};

const Table = memo(function Table({data, selected}) {
  const {name, fields, jump, ru, rows} = data;
  return <article className={"er-table" + (selected ? " er-selected" : "")}>
    <header className="er-grip">
      <span aria-hidden="true">⠿</span><strong title={name}>{name}</strong>
      <small>{String(rows)} {ru?"стр.":"rows"}</small>
    </header>
    {fields.map(([field, spec], i) => <div key={field} className="er-row">
      {(spec.primary_key || spec.unique || data.targets.has(i)) &&
        <Handle type="target" position={Position.Left} id={"in"+i}/>}
      <button className="nodrag" onClick={()=>jump(name, field)}
        title={(ru?"Открыть в редакторе · ":"Edit · ")+name+"."+field}>
        <b>{spec.primary_key?"PK":spec.references?"FK":spec.unique?"UQ":""}</b>
        <span>{field}</span><small>{spec.type}</small>
      </button>
      {spec.references && <Handle type="source" position={Position.Right} id={"out"+i}/>}
    </div>)}
  </article>;
});
const nodeTypes = {table:Table};

function layout(tables, ru, jump) {
  const graph = new dagre.graphlib.Graph().setGraph({rankdir:"LR", nodesep:44, ranksep:110});
  const nodes = Object.entries(tables).map(([name,table],index)=>{
    const fields = Object.entries(table.columns);
    const id = "t"+index;
    const height = HEADER + ROW*fields.length + 2;
    graph.setNode(id,{width:WIDTH,height});
    return {id,type:"table",dragHandle:".er-grip",ariaLabel:name,
      data:{name,fields,rows:table.rows,ru,jump,targets:new Set()},
      initialWidth:WIDTH,initialHeight:height};
  });
  const byName = new Map(nodes.map(node=>[node.data.name,node]));
  const edges = [];
  for (const node of nodes) {
    node.data.fields.forEach(([field,spec],i)=>{
      const ref = spec.references;
      const target = ref && byName.get(ref.table);
      if (!target) return;
      const j = target.data.fields.findIndex(([key])=>key===ref.column);
      if (j<0) return;
      target.data.targets.add(j);
      graph.setEdge(node.id,target.id,{});
      edges.push({id:node.id+"-"+i, source:node.id, target:target.id,
        sourceHandle:"out"+i,targetHandle:"in"+j,
        ariaLabel:node.data.name+"."+field+" → "+ref.table+"."+ref.column,
        markerEnd:{type:MarkerType.ArrowClosed,color:"#3778c4"},style:{stroke:"#3778c4",strokeWidth:2}});
    });
  }
  dagre.layout(graph);
  for (const node of nodes) {
    const {x,y,width,height} = graph.node(node.id);
    node.position = {x:x-width/2,y:y-height/2};
  }
  return {nodes,edges};
}

function Canvas({tables,ru,jump,view,selectedTable}) {
  const flow = useReactFlow();
  const [query,search] = useState("");
  const [index,select] = useState(0);
  const {nodes,edges} = useMemo(()=>layout(tables,ru,jump),[tables,ru,jump]);
  const term = query.trim().toLowerCase();
  const find = term => term ? nodes.filter(({data})=>data.name.toLowerCase().includes(term) ||
    data.fields.some(([field])=>(data.name+"."+field).toLowerCase().includes(term))) : [];
  const matches = find(term);
  function focus(list, i) {
    select(i);
    const node = list[i];
    if (!node) return;
    flow.setNodes(old=>old.map(n=>({...n,selected:n.id===node.id})));
    flow.fitView({...fitOptions,nodes:[node],duration:250});
  }
  function arrange() {
    view.current.positions = new Map();
    flow.setNodes(nodes.map(n=>({...n,position:{...n.position}})));
    requestAnimationFrame(()=>flow.fitView({...fitOptions,duration:280}));
  }
  // Only restore manual placement when the same tables and fields are present.
  const signature = useMemo(()=>JSON.stringify(nodes.map(n=>[n.data.name,n.data.fields.map(([key])=>key)])),[nodes]);
  const [initial] = useState(()=>{
    const saved=view.current.signature===signature ? view.current : {};
    return nodes.map(n=>({...n,position:saved.positions?.get(n.data.name) || n.position}));
  });
  const [viewport] = useState(view.current.signature===signature ? view.current.viewport : undefined);
  const [opening] = useState(()=>{
    const selected = initial.find(n=>n.data.name===selectedTable);
    return selected && initial.length>6 ? {...fitOptions,nodes:[selected],maxZoom:1} : fitOptions;
  });
  return <div className="er-canvas">
    <div className="er-tools">
      <form onSubmit={e=>{e.preventDefault();if(matches.length) focus(matches,(index+1)%matches.length);}}>
        <input type="search" className="df-search" aria-label={ru?"Поиск связей":"Search relationships"}
          placeholder={ru?"Таблица или поле…":"Table or field…"} value={query}
          onChange={event=>{
            const value=event.target.value;
            search(value);
            const key=value.trim().toLowerCase();
            const results=find(key);
            if(results.length) focus(results,0);
            else {select(0);flow.setNodes(old=>old.map(n=>({...n,selected:false})));}
          }}/>
        {term && <span role="status">{matches.length?(index+1)+" / "+matches.length:ru?"Нет совпадений":"No matches"}</span>}
        {matches.length>1 && <button aria-label={ru?"Следующая таблица":"Next table"}>→</button>}
      </form>
      <small>{ru?"Таблиц":"Tables"} · {nodes.length}　{ru?"Связей":"Links"} · {edges.length}</small>
      <button onClick={arrange}>{ru?"Расставить автоматически":"Auto layout"}</button>
    </div>
    <div className="er-surface">
      <ReactFlow defaultNodes={initial} defaultEdges={edges} nodeTypes={nodeTypes}
        defaultViewport={viewport} fitView={!viewport} fitViewOptions={opening}
        ariaLabelConfig={ru ? {
          "controls.zoomIn.ariaLabel":"Приблизить",
          "controls.zoomOut.ariaLabel":"Отдалить",
          "controls.fitView.ariaLabel":"Показать всю схему",
          "minimap.ariaLabel":"Мини-карта"
        } : {}}
        minZoom={0.02} maxZoom={2.5} nodesConnectable={false} deleteKeyCode={null}
        onMoveEnd={(_,position)=>{
          if(view.current.signature!==signature) view.current={signature};
          view.current.viewport=position;
        }}
        onNodeDragStop={()=>{
          view.current={signature,viewport:flow.getViewport(),
            positions:new Map(flow.getNodes().map(n=>[n.data.name,n.position]))};
        }}>
        <Background gap={22} size={1.3} color="#c0d2e7"/>
        <Controls showInteractive={false} fitViewOptions={fitOptions}/>
        {nodes.length>4 && <MiniMap pannable zoomable nodeColor="#78a9e3" maskColor="#cbdff699"/>}
      </ReactFlow>
    </div>
  </div>;
}

export default function Diagram(props) {
  return <ReactFlowProvider><Canvas {...props}/></ReactFlowProvider>;
}
