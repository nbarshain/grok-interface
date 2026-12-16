/** No network at all: only the page's own inline scripts and styles, and data: images and fonts. */
export const HTML_PLAN_CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:";

/** What the guard script posts to the drawer; any other message from the frame is ignored. */
export const SCROLL_MESSAGE = 'grok-html-scroll';
/** Frame → drawer: Cmd+F or Escape pressed in the plan (keys never reach the drawer), with the plan's selection. */
export const KEY_MESSAGE = 'grok-html-key';
/** Frame → drawer: the plan's visible text, as findText pieces; sent on FIND_START and, while finding, on changes. */
export const PIECES_MESSAGE = 'grok-html-pieces';
/** Drawer → frame: start or stop finding; show these piece ranges, the current one, and whether to scroll to it. */
export const FIND_START = 'grok-find-start';
export const FIND_STOP = 'grok-find-stop';
export const FIND_SHOW = 'grok-find-show';

const SKIP = 'script, style, noscript, template, button, select, [aria-hidden="true"]';
const BLOCK = 'p, li, h1, h2, h3, h4, h5, h6, td, th, dt, dd, blockquote, pre, summary, div, section, article';

/**
 * Find in the plan: the drawer can't reach into the sandboxed frame, so the frame sends its text, the drawer matches
 * it with findText like the formatted view, and the frame highlights and scrolls to what comes back.
 */
const finder =
  `(()=>{const post=(m)=>parent.postMessage(m,'*');let nodes=[],on=false,timer=0;` +
  `const send=()=>{if(!on||!document.body)return;const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT,{acceptNode:(n)=>{const e=n.parentElement;return !e||e.closest('${SKIP}')||!e.checkVisibility()?2:1}});` +
  `const pieces=[];let last;nodes=[];for(let n=w.nextNode();n;n=w.nextNode()){const b=n.parentElement.closest('${BLOCK}');pieces.push({text:n.data,newBlock:b!==last});last=b;nodes.push(n)}post({type:'${PIECES_MESSAGE}',pieces})};` +
  `const show=(ranges,index,reveal)=>{const rs=[];for(const [a,ao,b,bo] of ranges){try{const r=new Range();r.setStart(nodes[a],ao);r.setEnd(nodes[b],bo);rs.push(r)}catch{}}` +
  `CSS.highlights.set('grok-find-match',new Highlight(...rs));const c=new Highlight(...(rs[index]?[rs[index]]:[]));c.priority=1;CSS.highlights.set('grok-find-current',c);` +
  `const r=reveal&&rs[index]?rs[index].getBoundingClientRect():null;if(r&&(r.top<0||r.bottom>innerHeight))rs[index].startContainer.parentElement.scrollIntoView({block:'center'})};` +
  `new MutationObserver(()=>{clearTimeout(timer);timer=setTimeout(send,100)}).observe(document,{subtree:true,childList:true,characterData:true});` +
  `addEventListener('message',(e)=>{if(e.source!==parent)return;const d=e.data||{};if(d.type==='${FIND_START}'){on=true;send()}` +
  `else if(d.type==='${FIND_STOP}'){on=false;show([],0,false)}else if(d.type==='${FIND_SHOW}'&&Array.isArray(d.ranges))show(d.ranges,d.index,d.reveal)});` +
  `addEventListener('keydown',(e)=>{if(e.key==='Escape'||((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='f')){if(e.key!=='Escape')e.preventDefault();` +
  `post({type:'${KEY_MESSAGE}',key:e.key,metaKey:e.metaKey,ctrlKey:e.ctrlKey,altKey:e.altKey,shiftKey:e.shiftKey,selection:String(getSelection()||'')})}},true)})()`;

const FIND_STYLE = '<style>::highlight(grok-find-match){background-color:rgba(234,92,0,.33)}::highlight(grok-find-current){background-color:#9e6a03}</style>';

/**
 * Runs first in the plan's frame: restores the scroll position after a reload, reports scrolling to the drawer, and
 * keeps links from navigating the frame (CSP doesn't cover navigation); in-page #anchors still work.
 */
const guard = (scrollY: number) =>
  `<script>(()=>{const y=${scrollY};addEventListener('load',()=>{if(y)scrollTo(0,y)});` +
  `addEventListener('scroll',()=>parent.postMessage({type:'${SCROLL_MESSAGE}',y:scrollY},'*'),{passive:true});` +
  `addEventListener('click',(e)=>{const a=e.target instanceof Element&&e.target.closest('a[href]');` +
  `if(a&&!a.getAttribute('href').startsWith('#'))e.preventDefault()},true)})();${finder}</script>`;

/**
 * The plan as srcdoc. The CSP meta and the guard go right after the doctype, ahead of everything of the page's own
 * (even a script before its <head>): the parser opens an implied head for them, and the page's own <html> and <head>
 * tags just merge into it.
 */
export function htmlPlanSrcdoc(html: string, scrollY = 0): string {
  const top = `<meta http-equiv="Content-Security-Policy" content="${HTML_PLAN_CSP}">${FIND_STYLE}${guard(Math.max(0, Math.round(scrollY)) || 0)}`;
  const doctype = /^\s*<!doctype[^>]*>/i.exec(html);
  const at = doctype ? doctype[0].length : 0;
  return html.slice(0, at) + top + html.slice(at);
}
