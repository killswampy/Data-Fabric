import React, {memo, useEffect, useMemo, useState} from "react";
import {Background, BaseEdge, getSmoothStepPath, getViewportForBounds, Controls, Handle, MarkerType, MiniMap, Position, ReactFlow,
  ReactFlowProvider, useReactFlow, useStore} from "@xyflow/react";
import dagre from "@dagrejs/dagre";
import "@xyflow/react/dist/style.css";

const WIDTH = 254, HEADER = 44, ROW = 32;
const FIT_PADDING = 0.18, FIT_MAX_ZOOM = 1.15, MAX_ZOOM = 2.5;

function sceneBounds(nodes) {
  if (!nodes.length) return {left:0,top:0,right:WIDTH,bottom:HEADER};
  const left = Math.min(...nodes.map(node=>node.position.x));
  const top = Math.min(...nodes.map(node=>node.position.y));
  const right = Math.max(...nodes.map(node=>node.position.x+(node.measured?.width ?? node.initialWidth)));
  const bottom = Math.max(...nodes.map(node=>node.position.y+(node.measured?.height ?? node.initialHeight)));
  return {left,top,right,bottom};
}

function cameraLimits(bounds, width, height) {
  // Leave room for relation lines and for moving around the outermost tables.
  const marginX = Math.max(64, Math.min(240, width/MAX_ZOOM*0.4));
  const marginY = Math.max(64, Math.min(240, height/MAX_ZOOM*0.4));
  const extent = [[bounds.left-marginX,bounds.top-marginY],
    [bounds.right+marginX,bounds.bottom+marginY]];
  const fit = Math.min(width/(extent[1][0]-extent[0][0]),height/(extent[1][1]-extent[0][1]));
  return {extent,minZoom: width && height ? Math.min(0.8,fit*0.8) : 0.001};
}

function constrainViewport(viewport, {extent,minZoom}, width, height) {
  const zoom = Math.max(minZoom, Math.min(MAX_ZOOM,viewport.zoom));
  const ratio = zoom/viewport.zoom;
  function offset(value, size, min, max) {
    const centered = size/2+(value-size/2)*ratio;
    const lower = size-max*zoom, upper = -min*zoom;
    return lower > upper ? (lower+upper)/2 : Math.max(lower,Math.min(upper,centered));
  }
  return {x:offset(viewport.x,width,extent[0][0],extent[1][0]),
    y:offset(viewport.y,height,extent[0][1],extent[1][1]),zoom};
}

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

// Use Dagre waypoints for links spanning several ranks. After dragging,
// recompute from the live handle positions instead of using stale waypoints.
function Relation(props) {
  const {sourceX,sourceY,targetX,targetY,data,markerEnd,style} = props;
  const start = {x:sourceX,y:sourceY}, end = {x:targetX,y:targetY};
  const moved = (point,initial)=>Math.hypot(point.x-initial.x,point.y-initial.y)>2;
  let path;
  if(data.via.length && !moved(start,data.start) && !moved(end,data.end)){
    path = "M"+sourceX+","+sourceY;
    let last = start;
    for(const point of [...data.via,end]){
      const mid = (point.x+last.x)/2;
      path += " C"+mid+","+last.y+" "+mid+","+point.y+" "+point.x+","+point.y;
      last = point;
    }
  } else {
    [path]=getSmoothStepPath({...props,borderRadius:10,offset:24,stepPosition:data.lane});
  }
  return <BaseEdge path={path} style={style} markerEnd={markerEnd}/>;
}
const edgeTypes={relation:Relation};

function crossingCount(routes) {
  const side=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
  let count=0;
  const segments=routes.flatMap(({start,via,end})=>{
    const points=[start,...via,end];
    return points.slice(1).map((b,i)=>[points[i],b]);
  });
  for(let i=0;i<segments.length;i++){
    const [a,b]=segments[i];
    for(let j=0;j<i;j++){
      const [c,d]=segments[j];
      if(side(a,b,c)*side(a,b,d)<0 && side(c,d,a)*side(c,d,b)<0)count++;
    }
  }
  return count;
}

function arrangeGraph(nodes,edges,reverse) {
  const graph = new dagre.graphlib.Graph().setGraph({rankdir:"LR",nodesep:60,ranksep:140,edgesep:28});
  for(const node of reverse?[...nodes].reverse():nodes){
    graph.setNode(node.id,{width:WIDTH,height:node.initialHeight});
  }
  for(const edge of edges)graph.setEdge(edge.source,edge.target,{});
  dagre.layout(graph);
  const positions=nodes.map(node=>{
    const {x,y,width,height}=graph.node(node.id);
    return {x:x-width/2,y:y-height/2};
  });
  const routes=edges.map(edge=>{
    const from=graph.node(edge.source),to=graph.node(edge.target);
    return {
      start:{x:from.x+WIDTH/2,y:from.y-from.height/2+HEADER+1+ROW*(Number(edge.sourceHandle.slice(3))+0.5)},
      end:{x:to.x-WIDTH/2,y:to.y-to.height/2+HEADER+1+ROW*(Number(edge.targetHandle.slice(2))+0.5)},
      via:graph.edge(edge.source,edge.target).points.slice(2,-2),
      lane:0.3+(Number(edge.sourceHandle.slice(3))%5)*0.1
    };
  });
  return {positions,routes};
}

function layout(tables, ru, jump) {
  const nodes = Object.entries(tables).map(([name,table],index)=>{
    const fields = Object.entries(table.columns);
    const id = "t"+index;
    const height = HEADER + ROW*fields.length + 2;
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
      edges.push({id:node.id+"-"+i, source:node.id, target:target.id,
        sourceHandle:"out"+i,targetHandle:"in"+j,
        ariaLabel:node.data.name+"."+field+" → "+ref.table+"."+ref.column,
        markerEnd:{type:MarkerType.ArrowClosed,color:"#3778c4"},style:{stroke:"#3778c4",strokeWidth:2}});
    });
  }
  let best=arrangeGraph(nodes,edges,false);
  // Bound the quadratic comparison on unusually dense imports.
  if(edges.length>1 && edges.length<=100 && nodes.length<=60){
    const crossings=crossingCount(best.routes);
    if(crossings){
      const alternate=arrangeGraph(nodes,edges,true);
      if(crossingCount(alternate.routes)<crossings)best=alternate;
    }
  }
  nodes.forEach((node,i)=>{node.position=best.positions[i];});
  edges.forEach((edge,i)=>{edge.type="relation";edge.data=best.routes[i];});
  return {nodes,edges};
}

function Canvas({tables,ru,jump,view,selectedTable}) {
  const flow = useReactFlow();
  const width = useStore(state=>state.width);
  const height = useStore(state=>state.height);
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
    const target = getViewportForBounds(flow.getNodesBounds([node.id]),width,height,limits.minZoom,FIT_MAX_ZOOM,FIT_PADDING);
    flow.setViewport(constrainViewport(target,limits,width,height),{duration:250,interpolate:"linear"});
  }
  function arrange() {
    view.current.positions = new Map();
    flow.setNodes(nodes.map(n=>({...n,position:{...n.position}})));
    const nextBounds = sceneBounds(nodes);
    setBounds(nextBounds);
    const {minZoom} = cameraLimits(nextBounds,width,height);
    requestAnimationFrame(()=>flow.fitView({...fitOptions,minZoom,duration:280}));
  }
  // Only restore manual placement when the same tables and fields are present.
  const signature = useMemo(()=>JSON.stringify(nodes.map(n=>[n.data.name,n.data.fields.map(([key,c])=>[key,c.references])])),[nodes]);
  const [initial] = useState(()=>{
    const saved=view.current.signature===signature ? view.current : {};
    return nodes.map(n=>({...n,position:saved.positions?.get(n.data.name) || n.position}));
  });
  const [viewport] = useState(view.current.signature===signature ? view.current.viewport : undefined);
  const [bounds,setBounds] = useState(()=>sceneBounds(initial));
  const limits = useMemo(()=>cameraLimits(bounds,width,height),[bounds,width,height]);
  const fitOptions = {padding:FIT_PADDING,maxZoom:FIT_MAX_ZOOM,minZoom:limits.minZoom};
  const selected = initial.find(n=>n.data.name===selectedTable);
  const opening = selected && initial.length>6 ? {...fitOptions,nodes:[selected],maxZoom:1} : fitOptions;
  function restrict(position) {
    if (!width || !height) return position;
    const next = constrainViewport(position,limits,width,height);
    if (Math.abs(next.x-position.x)>0.01 || Math.abs(next.y-position.y)>0.01 || Math.abs(next.zoom-position.zoom)>0.000001) {
      flow.setViewport(next);
    }
    return next;
  }
  useEffect(()=>{
    if (flow.viewportInitialized) restrict(flow.getViewport());
  },[limits,flow]);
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
      <ReactFlow defaultNodes={initial} defaultEdges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} proOptions={{hideAttribution:true}}
        defaultViewport={viewport} fitView={!viewport} fitViewOptions={opening}
        ariaLabelConfig={ru ? {
          "controls.zoomIn.ariaLabel":"Приблизить",
          "controls.zoomOut.ariaLabel":"Отдалить",
          "controls.fitView.ariaLabel":"Показать всю схему",
          "minimap.ariaLabel":"Мини-карта"
        } : {}}
        minZoom={limits.minZoom} maxZoom={MAX_ZOOM} translateExtent={limits.extent}
        nodesConnectable={false} deleteKeyCode={null}
        onMoveEnd={(_,position)=>{
          if(view.current.signature!==signature) view.current={signature};
          view.current.viewport=restrict(position);
        }}
        onNodesChange={changes=>{
          if (changes.some(change=>change.type==="position" && !change.dragging)) {
            setBounds(sceneBounds(flow.getNodes()));
          }
        }}
        onNodeDragStop={()=>{
          const placed = flow.getNodes();
          setBounds(sceneBounds(placed));
          view.current={signature,viewport:flow.getViewport(),
            positions:new Map(placed.map(n=>[n.data.name,n.position]))};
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
