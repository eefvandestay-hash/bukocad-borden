/* BUKO chauffeursapp – losstaande demo.
   Speelt de ontwerpschermen (.dc.html) af zonder Claude. */
(function () {
  'use strict';
  var P = window.preact;
  var h = P.h, render = P.render, Component = P.Component;
  var SCREENS = window.SCREENS;
  var HOLE = /\{\{\s*([^}]*?)\s*\}\}/g;
  var WHOLE = /^\s*\{\{\s*([^}]*?)\s*\}\}\s*$/;

  /* ---------- DCLogic: basis voor de schermlogica ---------- */
  function DCLogic(props) {
    this.props = props || {};
    this.state = {};
  }
  DCLogic.prototype.setState = function (patch) {
    if (typeof patch === 'function') patch = patch(this.state, this.props);
    this.state = Object.assign({}, this.state, patch || {});
    if (this.__host) this.__host.forceUpdate();
  };
  DCLogic.prototype.forceUpdate = function () { if (this.__host) this.__host.forceUpdate(); };
  DCLogic.prototype.renderVals = function () { return {}; };

  /* ---------- sjablonen ---------- */
  var compiled = {};
  function compile(name) {
    if (compiled[name]) return compiled[name];
    var s = SCREENS[name];
    var doc = new DOMParser().parseFromString('<!doctype html><html><body>' + s.html + '</body></html>', 'text/html');
    var Cls = new Function('DCLogic', s.code + '\n;return Component;')(DCLogic);
    compiled[name] = { nodes: Array.prototype.slice.call(doc.body.childNodes), Cls: Cls };
    return compiled[name];
  }

  function lookup(expr, scope) {
    if (expr === 'true') return true;
    if (expr === 'false') return false;
    if (expr === 'null') return null;
    if (/^-?\d+(\.\d+)?$/.test(expr)) return Number(expr);
    if (/^'.*'$|^".*"$/.test(expr)) return expr.slice(1, -1);
    var parts = expr.split('.');
    var v = scope;
    for (var i = 0; i < parts.length; i++) {
      if (v == null) return undefined;
      v = v[parts[i]];
    }
    return v;
  }
  function attrVal(raw, scope) {
    var m = WHOLE.exec(raw);
    if (m) return lookup(m[1], scope);
    if (raw.indexOf('{{') < 0) return raw;
    return raw.replace(HOLE, function (_, e) { var v = lookup(e, scope); return v == null ? '' : String(v); });
  }
  var TEXT_INPUT = { text: 1, password: 1, search: 1, email: 1, number: 1, tel: 1, url: 1 };
  function eventName(lname, node) {
    var ev = lname.slice(2);
    if (ev === 'change') {
      var t = node.localName;
      var type = (node.getAttribute('type') || 'text').toLowerCase();
      if (t === 'textarea' || (t === 'input' && TEXT_INPUT[type])) return 'onInput';
      return 'onChange';
    }
    var map = { click: 'onClick', input: 'onInput', pointerdown: 'onPointerDown', pointerup: 'onPointerUp', pointermove: 'onPointerMove', keydown: 'onKeyDown', keyup: 'onKeyUp', focus: 'onFocus', blur: 'onBlur', submit: 'onSubmit' };
    return map[ev] || ('on' + ev.charAt(0).toUpperCase() + ev.slice(1));
  }

  function conv(node, scope, out) {
    if (node.nodeType === 3) {
      var t = node.nodeValue;
      out.push(t.indexOf('{{') < 0 ? t : t.replace(HOLE, function (_, e) { var v = lookup(e, scope); return v == null ? '' : String(v); }));
      return;
    }
    if (node.nodeType !== 1) return;
    var tag = node.localName;
    var kids = node.childNodes, i;
    if (tag === 'sc-if') {
      if (attrVal(node.getAttribute('value') || '', scope)) for (i = 0; i < kids.length; i++) conv(kids[i], scope, out);
      return;
    }
    if (tag === 'sc-for') {
      var list = attrVal(node.getAttribute('list') || '', scope) || [];
      var as = node.getAttribute('as') || 'item';
      for (var j = 0; j < list.length; j++) {
        var sc = Object.create(scope);
        sc[as] = list[j];
        sc[as + 'Index'] = j;
        for (i = 0; i < kids.length; i++) conv(kids[i], sc, out);
      }
      return;
    }
    var props = {};
    var at = node.attributes;
    for (i = 0; i < at.length; i++) {
      var name = at[i].name, lname = name.toLowerCase();
      if (lname.indexOf('hint-placeholder') === 0) continue;
      var val = attrVal(at[i].value, scope);
      if (lname.indexOf('on') === 0 && lname.length > 2) {
        if (typeof val === 'function') props[eventName(lname, node)] = val;
      } else if (lname === 'ref') {
        if (typeof val === 'function') props.ref = val;
      } else if (lname === 'checked' || lname === 'disabled' || lname === 'selected' || lname === 'readonly' || lname === 'required' || lname === 'multiple') {
        props[lname === 'readonly' ? 'readOnly' : lname] = typeof val === 'boolean' ? val : (val !== 'false' && val != null);
      } else if (lname === 'value') {
        props.value = val == null ? '' : val;
      } else if (lname === 'style' || lname === 'class') {
        props[lname] = val == null ? '' : String(val);
      } else {
        if (val === false || val == null) { if (lname.indexOf('aria-') === 0) props[name] = 'false'; continue; }
        props[name] = val === true ? (lname.indexOf('aria-') === 0 ? 'true' : '') : val;
      }
    }
    var children = [];
    for (i = 0; i < kids.length; i++) conv(kids[i], scope, children);
    out.push(h.apply(null, [tag, props].concat(children)));
  }

  /* ---------- scherm-host ---------- */
  function Host(props) {
    Component.call(this, props);
    var c = compile(props.name);
    this.c = c;
    this.inst = new c.Cls(Object.assign({}, SCREENS[props.name].props || {}));
    this.inst.__host = this;
  }
  Host.prototype = Object.create(Component.prototype);
  Host.prototype.constructor = Host;
  Host.prototype.componentDidMount = function () { if (this.inst.componentDidMount) this.inst.componentDidMount(); };
  Host.prototype.componentWillUnmount = function () { if (this.inst.componentWillUnmount) this.inst.componentWillUnmount(); };
  Host.prototype.render = function () {
    var vals;
    try { vals = this.inst.renderVals() || {}; } catch (e) { console.error(e); vals = {}; }
    var out = [];
    for (var i = 0; i < this.c.nodes.length; i++) conv(this.c.nodes[i], vals, out);
    return out;
  };

  /* ---------- schil: schalen, navigatie, menu ---------- */
  var stage = document.getElementById('stage');
  var frame = document.getElementById('frame');
  var cssEl = document.getElementById('screen-css');
  var menu = document.getElementById('menu');
  var huidig = null, teller = 0;

  function schaal() {
    if (!huidig) return;
    var s = SCREENS[huidig];
    var vw = window.innerWidth, vh = window.innerHeight;
    var k = Math.min(vw / s.w, vh / s.h);
    if (k > 1.6) k = 1.6;
    frame.style.width = s.w + 'px';
    frame.style.height = s.h + 'px';
    frame.style.transform = 'translate(-50%, -50%) scale(' + k + ')';
  }
  window.addEventListener('resize', schaal);

  function toon(name) {
    if (!SCREENS[name]) { toonMenu(); return; }
    menu.hidden = true;
    stage.hidden = false;
    huidig = name;
    cssEl.textContent = SCREENS[name].css;
    document.title = 'BUKO demo · ' + SCREENS[name].title;
    teller++;
    render(null, frame);
    render(h(Host, { name: name, key: teller }), frame);
    frame.scrollTop = 0;
    schaal();
    try { localStorage.setItem('buko.demo.laatste', name); } catch (e) {}
  }
  function toonMenu() {
    render(null, frame);
    huidig = null;
    cssEl.textContent = '';
    stage.hidden = true;
    menu.hidden = false;
    document.title = 'BUKO chauffeursapp – demo';
    bouwMenu();
  }
  function route() {
    var m = /^#\/([A-Za-z0-9]+)$/.exec(location.hash);
    if (m) toon(m[1]); else toonMenu();
  }
  window.addEventListener('hashchange', route);
  function ga(name) {
    if (location.hash === '#/' + name) toon(name); else location.hash = '#/' + name;
  }

  // Links tussen schermen: na de eigen klik-afhandeling van het scherm.
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a) return;
    var m = /^([A-Za-z0-9]+)\.dc\.html$/.exec(a.getAttribute('href') || '');
    if (!m) return;
    e.preventDefault();
    if (SCREENS[m[1]]) ga(m[1]);
  });

  document.getElementById('menuknop').addEventListener('click', function () { location.hash = ''; });

  /* ---------- startmenu ---------- */
  function wissen() {
    try {
      Object.keys(localStorage).filter(function (k) { return k.indexOf('buko.field.') === 0 || k.indexOf('buko.plate.') === 0 || k.indexOf('buko.inspect.') === 0; }).forEach(function (k) { localStorage.removeItem(k); });
    } catch (e) {}
  }
  function bouwMenu() {
    var lijst = document.getElementById('alle');
    if (lijst.childElementCount) return;
    var groepen = { telefoon: 'Telefoon', tablet: 'Tablet', plate: 'PLATE \u00b7 kentekenregistratie', inspect: 'INSPECT \u00b7 meldingen en inspecties' };
    Object.keys(groepen).forEach(function (g) {
      var namen = Object.keys(SCREENS).filter(function (n) { return (SCREENS[n].page || 'telefoon') === g; });
      namen.sort(function (a, b) { return SCREENS[a].title.localeCompare(SCREENS[b].title, 'nl', { numeric: true }); });
      var kop = document.createElement('h3');
      kop.textContent = groepen[g] + ' (' + namen.length + ')';
      lijst.appendChild(kop);
      var ul = document.createElement('ul');
      namen.forEach(function (n) {
        var li = document.createElement('li');
        var a = document.createElement('a');
        a.href = '#/' + n;
        a.textContent = SCREENS[n].title;
        li.appendChild(a);
        ul.appendChild(li);
      });
      lijst.appendChild(ul);
    });
  }
  document.getElementById('wis').addEventListener('click', function () {
    wissen();
    var s = document.getElementById('wisstatus');
    s.textContent = 'Alle ingevulde demogegevens zijn gewist.';
    setTimeout(function () { s.textContent = ''; }, 4000);
  });
  Array.prototype.forEach.call(document.querySelectorAll('[data-start]'), function (b) {
    b.addEventListener('click', function () {
      var n = b.getAttribute('data-start');
      if (b.hasAttribute('data-auto')) {
        var suf = window.innerWidth < 600 ? 'Tel' : (window.innerHeight > window.innerWidth ? 'P' : '');
        if (SCREENS[n + suf]) n = n + suf;
      }
      ga(n);
    });
  });
  var vol = document.getElementById('volscherm');
  if (vol) vol.addEventListener('click', function () {
    var el = document.documentElement;
    if (el.requestFullscreen) el.requestFullscreen().catch(function () {});
  });

  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    navigator.serviceWorker.register('sw.js').catch(function () {});
  }
  route();
})();
