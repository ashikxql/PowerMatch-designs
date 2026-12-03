/*!
 * dc-lite.js — a tiny, dependency-free runtime for the exported design pages.
 *
 * Each page carries:
 *   <script type="text/x-dc-template">  … markup with {{holes}}, <sc-if>, <sc-for> …  </script>
 *   <script type="text/x-dc" data-dc-script data-props='{…}'> class Component extends DCLogic {…} </script>
 *
 * The runtime parses the template once, calls Component#renderVals() on every
 * state change and patches the live DOM in place (so focus and scroll survive).
 */
(function () {
  'use strict';

  var SVG_NS = 'http://www.w3.org/2000/svg';
  var VOID = { area: 1, base: 1, br: 1, col: 1, embed: 1, hr: 1, img: 1, input: 1, link: 1, meta: 1, source: 1, track: 1, wbr: 1 };
  var HOLE = /\{\{\s*([^}]*?)\s*\}\}/g;
  var SINGLE_HOLE = /^\{\{\s*([^}]*?)\s*\}\}$/;

  /* ---------------------------------------------------------------- parse */

  var decoder = document.createElement('textarea');
  function decode(s) {
    if (s.indexOf('&') === -1) return s;
    decoder.innerHTML = s;
    return decoder.value;
  }

  function parse(src) {
    var root = { tag: '#root', attrs: [], children: [] };
    var stack = [root];
    var re = /<!--[\s\S]*?-->|<\/([a-zA-Z][\w:-]*)\s*>|<([a-zA-Z][\w:-]*)((?:\s+[^\s=\/>]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>/g;
    var attrRe = /([^\s=\/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
    var last = 0, m;
    function top() { return stack[stack.length - 1]; }
    function text(t) { if (t) top().children.push(decode(t)); }
    while ((m = re.exec(src))) {
      text(src.slice(last, m.index));
      last = re.lastIndex;
      if (m[0].charAt(1) === '!') continue;
      if (m[1]) {
        var close = m[1];
        for (var i = stack.length - 1; i > 0; i--) {
          if (stack[i].tag === close) { stack.length = i; break; }
        }
        continue;
      }
      var node = { tag: m[2], attrs: [], children: [] }, a;
      attrRe.lastIndex = 0;
      while ((a = attrRe.exec(m[3] || ''))) {
        var v = a[2] != null ? a[2] : a[3] != null ? a[3] : a[4] != null ? a[4] : '';
        node.attrs.push([a[1], decode(v)]);
      }
      top().children.push(node);
      if (!m[4] && !VOID[m[2].toLowerCase()]) stack.push(node);
    }
    text(src.slice(last));
    return root;
  }

  /* ---------------------------------------------------------------- holes */

  function lookup(expr, scope) {
    if (expr === 'true') return true;
    if (expr === 'false') return false;
    if (expr === 'null') return null;
    if (expr === 'undefined' || expr === '') return undefined;
    if (/^-?\d+(\.\d+)?$/.test(expr)) return Number(expr);
    if (/^(['"]).*\1$/.test(expr)) return expr.slice(1, -1);
    var parts = expr.split('.'), v = scope;
    for (var i = 0; i < parts.length; i++) {
      if (v == null) return undefined;
      v = v[parts[i]];
    }
    return v;
  }
  function str(v) { return v == null || v === false ? '' : String(v); }
  function interp(s, scope) {
    return s.indexOf('{{') === -1 ? s : s.replace(HOLE, function (_, e) { return str(lookup(e, scope)); });
  }
  function attrValue(raw, scope) {
    var m = SINGLE_HOLE.exec(raw);
    return m ? { raw: true, v: lookup(m[1], scope) } : { raw: false, v: interp(raw, scope) };
  }

  /* --------------------------------------------------------------- render */

  function getAttr(node, name) {
    for (var i = 0; i < node.attrs.length; i++) if (node.attrs[i][0] === name) return node.attrs[i][1];
    return null;
  }

  function renderChildren(nodes, scope, out) {
    for (var i = 0; i < nodes.length; i++) renderNode(nodes[i], scope, out);
    return out;
  }

  function renderNode(node, scope, out) {
    if (typeof node === 'string') { out.push(interp(node, scope)); return; }
    var tag = node.tag.toLowerCase();
    if (tag === 'sc-if') {
      var cond = attrValue(getAttr(node, 'value') || '', scope).v;
      if (cond) renderChildren(node.children, scope, out);
      return;
    }
    if (tag === 'sc-for') {
      var list = attrValue(getAttr(node, 'list') || '', scope).v || [];
      var as = getAttr(node, 'as') || 'item';
      for (var i = 0; i < list.length; i++) {
        var s = Object.create(scope);
        s[as] = list[i];
        s.$index = i;
        renderChildren(node.children, s, out);
      }
      return;
    }
    var v = { tag: node.tag, attrs: {}, events: {}, props: {}, children: [] };
    for (var j = 0; j < node.attrs.length; j++) {
      var name = node.attrs[j][0];
      if (name.indexOf('hint-') === 0) continue;
      var val = attrValue(node.attrs[j][1], scope);
      if (/^on[A-Z]/.test(name)) { if (typeof val.v === 'function') v.events[name] = val.v; continue; }
      if ((name === 'value' || name === 'checked') && /^(input|textarea|select)$/.test(tag)) { v.props[name] = val.v; continue; }
      if (!val.raw) { v.attrs[name] = val.v; continue; }
      var x = val.v;
      if (/^(aria|data)-/.test(name)) { if (x != null) v.attrs[name] = String(x); }
      else if (x === true) v.attrs[name] = '';
      else if (x != null && x !== false) v.attrs[name] = String(x);
    }
    renderChildren(node.children, scope, v.children);
    out.push(v);
  }

  /* ---------------------------------------------------------------- patch */

  function eventType(name, el) {
    var t = name.slice(2).toLowerCase();
    if (t === 'doubleclick') return 'dblclick';
    if (t === 'change') {
      var tag = el.tagName.toLowerCase(), type = (el.getAttribute('type') || '').toLowerCase();
      if (tag === 'textarea' || (tag === 'input' && !/^(checkbox|radio|file)$/.test(type))) return 'input';
    }
    return t;
  }

  function dispatch(e) {
    var h = this.__dcEv && this.__dcEv[e.type];
    if (h) h.call(this, e);
  }

  function create(v, inSvg) {
    if (typeof v === 'string') return document.createTextNode(v);
    var svg = inSvg || v.tag.toLowerCase() === 'svg';
    var el = svg ? document.createElementNS(SVG_NS, v.tag) : document.createElement(v.tag);
    update(el, v, svg);
    return el;
  }

  function update(el, v, svg) {
    var old = el.__dcAttrs || {}, k;
    for (k in old) if (!(k in v.attrs)) el.removeAttribute(k);
    for (k in v.attrs) if (old[k] !== v.attrs[k] || el.getAttribute(k) !== v.attrs[k]) el.setAttribute(k, v.attrs[k]);
    el.__dcAttrs = v.attrs;

    var ev = {};
    for (k in v.events) {
      var t = eventType(k, el);
      ev[t] = v.events[k];
      if (!el.__dcBound) el.__dcBound = {};
      if (!el.__dcBound[t]) { el.addEventListener(t, dispatch); el.__dcBound[t] = 1; }
    }
    el.__dcEv = ev;

    patchChildren(el, v.children, svg && el.tagName.toLowerCase() !== 'foreignobject');

    if ('checked' in v.props) el.checked = !!v.props.checked;
    if ('value' in v.props && el.type !== 'file') {
      var nv = str(v.props.value);
      if (el.value !== nv) el.value = nv;
    }
  }

  function same(dom, v) {
    if (typeof v === 'string') return dom.nodeType === 3;
    return dom.nodeType === 1 && dom.tagName.toLowerCase() === v.tag.toLowerCase();
  }

  function patchChildren(parent, vkids, inSvg) {
    var doms = parent.childNodes;
    for (var i = 0; i < vkids.length; i++) {
      var v = vkids[i], d = doms[i];
      if (d && same(d, v)) {
        if (typeof v === 'string') { if (d.nodeValue !== v) d.nodeValue = v; }
        else update(d, v, inSvg || v.tag.toLowerCase() === 'svg');
      } else {
        var n = create(v, inSvg);
        if (d) parent.replaceChild(n, d); else parent.appendChild(n);
      }
    }
    while (doms.length > vkids.length) parent.removeChild(parent.lastChild);
  }

  /* -------------------------------------------------------------- DCLogic */

  function DCLogic(props) {
    this.props = props || {};
    this.state = {};
  }
  DCLogic.prototype.setState = function (patch, cb) {
    var part = typeof patch === 'function' ? patch(this.state, this.props) : patch;
    if (part) this.state = Object.assign({}, this.state, part);
    this.__schedule(cb);
  };
  DCLogic.prototype.forceUpdate = function (cb) { this.__schedule(cb); };
  DCLogic.prototype.__schedule = function (cb) {
    var self = this;
    if (cb) (self.__cbs = self.__cbs || []).push(cb);
    if (self.__pending) return;
    self.__pending = true;
    if (!('__prevState' in self)) self.__prevState = self.__committed;
    Promise.resolve().then(function () { self.__pending = false; self.__render(); });
  };
  DCLogic.prototype.renderVals = function () { return {}; };
  window.DCLogic = DCLogic;

  /* ----------------------------------------------------------------- boot */

  function mount() {
    var tpl = document.querySelector('script[type="text/x-dc-template"]');
    var logic = document.querySelector('script[data-dc-script]');
    if (!tpl) return;
    var tree = parse(tpl.textContent);
    var props = {};
    var Component = DCLogic;
    if (logic) {
      try {
        var decl = JSON.parse(logic.getAttribute('data-props') || '{}');
        Object.keys(decl).forEach(function (k) { if (k.charAt(0) !== '$' && 'default' in decl[k]) props[k] = decl[k].default; });
      } catch (e) { console.warn('dc-lite: bad data-props', e); }
      Component = new Function('DCLogic', logic.textContent + '\n;return Component;')(DCLogic);
    }
    var host = document.createElement('div');
    host.setAttribute('data-dc-root', '');
    host.style.display = 'contents';
    tpl.parentNode.insertBefore(host, tpl);

    var inst = new Component(props);
    var mounted = false;
    inst.__render = function () {
      var vals = inst.renderVals() || {};
      var scope = Object.assign(Object.create(null), vals);
      patchChildren(host, renderChildren(tree.children, scope, []), false);
      var prev = inst.__prevState;
      delete inst.__prevState;
      inst.__committed = inst.state;
      var cbs = inst.__cbs || [];
      inst.__cbs = [];
      if (!mounted) { mounted = true; if (inst.componentDidMount) inst.componentDidMount(); }
      else if (inst.componentDidUpdate) inst.componentDidUpdate(inst.props, prev);
      cbs.forEach(function (f) { f(); });
    };
    inst.__render();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
})();
