export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'className') node.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k in node && k !== 'list') node[k] = v;
    else node.setAttribute(k, String(v));
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    if (child instanceof Node) node.appendChild(child);
    else node.appendChild(document.createTextNode(String(child)));
  }
  return node;
}

export function verdictClass(verdict) {
  if (verdict === 'GO' || verdict === 'READY' || verdict === 'ALIGNED_DONE') return 'pill pill-go';
  if (verdict === 'CONDITIONAL_GO' || verdict === 'NEEDS_ATTENTION' || verdict === 'TRACKED_IN_PROGRESS') return 'pill pill-warn';
  return 'pill pill-nogo';
}

export function scoreColor(score) {
  if (score >= 85) return '#1f845a';
  if (score >= 60) return '#d97706';
  return '#c9372c';
}

/**
 * Renders a crisp SVG radial confidence gauge without using raw HTML interpolation.
 */
export function buildGaugeSvg(score, label) {
  const ns = 'http://www.w3.org/2000/svg';
  const r = 56;
  const circ = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(100, Number(score) || 0));
  const offset = circ * (1 - pct / 100);
  const color = scoreColor(pct);

  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', '148');
  svg.setAttribute('height', '148');
  svg.setAttribute('viewBox', '0 0 148 148');

  const bg = document.createElementNS(ns, 'circle');
  bg.setAttribute('cx', '74');
  bg.setAttribute('cy', '74');
  bg.setAttribute('r', String(r));
  bg.setAttribute('fill', 'none');
  bg.setAttribute('stroke', '#ebecf0');
  bg.setAttribute('stroke-width', '12');
  svg.appendChild(bg);

  const fg = document.createElementNS(ns, 'circle');
  fg.setAttribute('cx', '74');
  fg.setAttribute('cy', '74');
  fg.setAttribute('r', String(r));
  fg.setAttribute('fill', 'none');
  fg.setAttribute('stroke', color);
  fg.setAttribute('stroke-width', '12');
  fg.setAttribute('stroke-linecap', 'round');
  fg.setAttribute('stroke-dasharray', String(circ));
  fg.setAttribute('stroke-dashoffset', String(offset));
  fg.setAttribute('transform', 'rotate(-90 74 74)');
  svg.appendChild(fg);

  const num = document.createElementNS(ns, 'text');
  num.setAttribute('x', '74');
  num.setAttribute('y', '72');
  num.setAttribute('text-anchor', 'middle');
  num.setAttribute('font-size', '30');
  num.setAttribute('font-weight', '800');
  num.setAttribute('fill', '#172b4d');
  num.textContent = String(pct);
  svg.appendChild(num);

  const sub = document.createElementNS(ns, 'text');
  sub.setAttribute('x', '74');
  sub.setAttribute('y', '94');
  sub.setAttribute('text-anchor', 'middle');
  sub.setAttribute('font-size', '11');
  sub.setAttribute('font-weight', '600');
  sub.setAttribute('fill', '#5e6c84');
  sub.textContent = label || 'CONFIDENCE';
  svg.appendChild(sub);

  return svg;
}
