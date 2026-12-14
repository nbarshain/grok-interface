/** No network at all: only the page's own inline scripts and styles, and data: images and fonts. */
export const HTML_PLAN_CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:";

/** What the guard script posts to the drawer; any other message from the frame is ignored. */
export const SCROLL_MESSAGE = 'grok-html-scroll';

/**
 * Runs first in the plan's frame: restores the scroll position after a reload, reports scrolling to the drawer, and
 * keeps links from navigating the frame (CSP doesn't cover navigation); in-page #anchors still work.
 */
const guard = (scrollY: number) =>
  `<script>(()=>{const y=${scrollY};addEventListener('load',()=>{if(y)scrollTo(0,y)});` +
  `addEventListener('scroll',()=>parent.postMessage({type:'${SCROLL_MESSAGE}',y:scrollY},'*'),{passive:true});` +
  `addEventListener('click',(e)=>{const a=e.target instanceof Element&&e.target.closest('a[href]');` +
  `if(a&&!a.getAttribute('href').startsWith('#'))e.preventDefault()},true)})()</script>`;

/**
 * The plan as srcdoc. The CSP meta and the guard go right after the doctype, ahead of everything of the page's own
 * (even a script before its <head>): the parser opens an implied head for them, and the page's own <html> and <head>
 * tags just merge into it.
 */
export function htmlPlanSrcdoc(html: string, scrollY = 0): string {
  const top = `<meta http-equiv="Content-Security-Policy" content="${HTML_PLAN_CSP}">${guard(Math.max(0, Math.round(scrollY)) || 0)}`;
  const doctype = /^\s*<!doctype[^>]*>/i.exec(html);
  const at = doctype ? doctype[0].length : 0;
  return html.slice(0, at) + top + html.slice(at);
}
