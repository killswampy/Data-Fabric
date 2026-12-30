import React, { useMemo, useRef } from "react";
import { CST, Lexer } from "yaml";

export function highlight(text) {
  // The lexer works while the document is incomplete, including during typing.
  const parts = [];
  let scalar = false;
  for (const source of new Lexer().lex(text)) {
    const type = scalar ? "plain" : CST.tokenType(source);
    scalar = type === "scalar";
    if (scalar || type === "doc-mode" || type === "flow-error-end") continue;
    let kind;
    if (type === "map-value-ind") {
      const previous = parts.at(-1)?.type === "space" ? parts.at(-2) : parts.at(-1);
      if (previous?.kind) previous.kind = "key";
    } else if (type === "comment") kind = "comment";
    else if (type === "plain") {
      if (/^(true|false|null|~)$/i.test(source)) kind = "literal";
      else if (/^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i.test(source)) kind = "number";
      else kind = "string";
    } else if (type?.endsWith("scalar")) kind = "string";
    parts.push({type, kind, source});
  }
  return parts.map(({kind, source}, i) =>
    kind ? <span key={i} className={"yaml-" + kind}>{source}</span> : source);
}

export default function YamlEditor({value, ...props}) {
  const preview = useRef(null);
  const tokens = useMemo(() => highlight(value), [value]);
  function sync(event) {
    preview.current.scrollTop = event.currentTarget.scrollTop;
    preview.current.scrollLeft = event.currentTarget.scrollLeft;
  }
  return (
    <div className="yaml-source">
      <pre aria-hidden="true" ref={preview}>{tokens}{"\n"}</pre>
      <textarea {...props} className="yaml-input" wrap="off" spellCheck={false}
        value={value} onScroll={sync}/>
    </div>
  );
}
