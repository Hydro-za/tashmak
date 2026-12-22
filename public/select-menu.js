/* One look for every dropdown, in the app and in the calculator and pricing pages. The real <select> (or text box with
   suggestions) stays in the page and keeps its value and events; only its list is replaced. If this file does not load, the normal list opens. */
(function () {
  if (window.__selectMenu) return; window.__selectMenu = true;
  var owner = null, pop = null, list = null, search = null, rows = [], at = -1, touched = null;
  var el = function (tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  var find = function (e) {
    var t = e.target; if (!t || !t.matches) return null;
    return t.matches('select:not([multiple]):not([size]),input[list],input[data-list]') && !t.disabled && !t.readOnly ? t : null;
  };
  var isInput = function () { return owner.tagName === 'INPUT'; };

  function close(focus) {
    if (!pop) return; var o = owner; pop.remove(); o.removeAttribute('aria-expanded'); o.classList.remove('menu-open'); owner = pop = list = search = null; rows = [];
    if (focus && o.isConnected) o.focus({ preventScroll: true });
  }
  function mark(i, scroll) {
    if (rows[at]) rows[at].classList.remove('at'); at = i; var r = rows[at], f = search || list; if (!r) { f.removeAttribute('aria-activedescendant'); return; }
    r.classList.add('at'); (isInput() ? owner : f).setAttribute('aria-activedescendant', r.id); if (!scroll) return;
    // scroll only the list: scrollIntoView would also move the page behind it
    var b = r.getBoundingClientRect(), l = list.getBoundingClientRect(); if (b.top < l.top) list.scrollTop -= l.top - b.top; else if (b.bottom > l.bottom) list.scrollTop += b.bottom - l.bottom;
  }
  function choose(row) {
    var o = owner, v = row.dataset.value, was = o.tagName === 'SELECT' ? o.selectedIndex : o.value;
    close(true); if (!o.isConnected) return;
    if (o.tagName === 'SELECT') { if (was === Number(row.dataset.index)) return; o.selectedIndex = Number(row.dataset.index); } else { if (was === v) return; o.value = v; }
    o.dispatchEvent(new Event('input', { bubbles: true })); o.dispatchEvent(new Event('change', { bubbles: true }));
  }
  function fill() {
    var term = (search ? search.value : isInput() ? owner.value : '').trim().toLowerCase(), group = null;
    var source = isInput() ? document.getElementById(owner.dataset.list) : owner, options = source ? Array.prototype.slice.call(source.querySelectorAll('option')) : [];
    // a suggestion that is already picked should not hide the other suggestions
    if (isInput() && options.some(function (o) { return o.value.toLowerCase() === term; })) term = '';
    list.textContent = ''; rows = [];
    options.forEach(function (o, i) {
      var label = (o.label || o.value).trim(), g = o.parentNode.tagName === 'OPTGROUP' ? o.parentNode : null;
      if (o.hidden || (term && (label + ' ' + (g ? g.label : '')).toLowerCase().indexOf(term) < 0)) return;
      if (g && g !== group) list.append(el('div', 'pickmenu-group', g.label)); group = g;
      var on = isInput() ? o.value === owner.value : o.selected, off = o.disabled || (g && g.disabled), row = el('div', 'pickmenu-row' + (on ? ' on' : '') + (off ? ' off' : ''));
      row.setAttribute('role', 'option'); row.setAttribute('aria-selected', on); row.dataset.value = o.value; row.dataset.index = i;
      row.append(el('span', '', label)); var tick = el('i', '', on ? '✓' : ''); tick.setAttribute('aria-hidden', 'true'); row.append(tick);
      if (off) row.setAttribute('aria-disabled', 'true'); else { row.id = 'selmenu-' + rows.length; rows.push(row); }
      list.append(row);
    });
    if (!rows.length) { if (isInput()) { pop.hidden = true; return; } list.append(el('p', 'muted', 'Nothing matches.')); }
    pop.hidden = false; at = -1; var now = rows.findIndex(function (r) { return r.classList.contains('on'); });
    mark(isInput() ? -1 : term ? 0 : Math.max(0, now), true);
  }
  function place() {
    if (!pop) return; if (!owner.isConnected) { close(); return; }
    var r = owner.getBoundingClientRect(), top = 0, bottom = window.innerHeight, wide = document.documentElement.clientWidth;
    // the calculator frame is taller than the screen: use the part of it that can be seen
    try { var f = window.frameElement && window.frameElement.getBoundingClientRect(); if (f) { top = Math.max(0, -f.top); bottom = Math.min(bottom, window.parent.innerHeight - f.top); } } catch (e) { /* not embedded */ }
    pop.style.minWidth = Math.min(Math.max(r.width, 180), wide - 16) + 'px'; pop.style.left = pop.style.top = '0px';
    var below = bottom - r.bottom, above = r.top - top, up = below < Math.min(pop.offsetHeight, 200) + 12 && above > below;
    list.style.maxHeight = Math.max(130, Math.min(300, (up ? above : below) - (search ? 90 : 34))) + 'px';
    var p = pop.getBoundingClientRect(), x = Math.max(8, Math.min(r.left, wide - p.width - 8)), y = up ? r.top - p.height - 6 : r.bottom + 6;
    pop.style.left = x - p.left + 'px'; pop.style.top = y - p.top + 'px';
  }
  function open(o) {
    close(); owner = o; if (o.list) { o.dataset.list = o.getAttribute('list'); o.removeAttribute('list'); o.autocomplete = 'off'; }
    var name = o.getAttribute('aria-label') || (o.labels && o.labels[0] && o.labels[0].textContent.trim()) || 'Options';
    pop = el('div', 'pickmenu-pop selmenu'); list = el('div', 'pickmenu-list'); list.id = 'selmenu-list'; list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', name); list.tabIndex = -1;
    if (!isInput() && o.options.length > 8) {
      search = el('input'); search.type = 'search'; search.placeholder = 'Search…'; search.autocomplete = 'off'; search.setAttribute('role', 'combobox'); search.setAttribute('aria-expanded', 'true'); search.setAttribute('aria-controls', list.id); search.setAttribute('aria-label', 'Search ' + name);
      pop.append(search);
    }
    pop.append(list); (o.closest('dialog') || document.body).append(pop); o.setAttribute('aria-expanded', 'true'); o.classList.add('menu-open');
    fill(); place(); if (at >= 0) mark(at, true); if (!isInput()) (search || list).focus({ preventScroll: true });
    // the page's own handlers must not see typing in the search box as an edit to the form
    ['input', 'change', 'keydown', 'click', 'mousedown'].forEach(function (t) { pop.addEventListener(t, function (e) { e.stopPropagation(); if (t === 'input') { fill(); place(); } else if (t === 'keydown') keys(e); }); });
    pop.addEventListener('mousedown', function (e) { if (e.target !== search) e.preventDefault(); });
    pop.addEventListener('click', function (e) { var r = e.target.closest('.pickmenu-row'); if (r && rows.indexOf(r) >= 0) choose(r); });
    pop.addEventListener('pointermove', function (e) { var i = rows.indexOf(e.target.closest('.pickmenu-row')); if (i >= 0 && i !== at) mark(i); });
  }
  function keys(e) {
    var n = rows.length, move = { ArrowDown: at + 1, ArrowUp: at < 0 ? n - 1 : at - 1 + n }[e.key];
    if (move != null) { e.preventDefault(); if (n) mark(move % n, true); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); }
    else if (e.key === 'Tab') close(true);
    else if (e.key === 'Enter' || (e.key === ' ' && !search && !isInput())) { if (rows[at]) { e.preventDefault(); choose(rows[at]); } else if (isInput()) close(); }
    else if (!search && !isInput() && e.key.length === 1) { var i = rows.findIndex(function (r) { return r.textContent.trim().toLowerCase().indexOf(e.key.toLowerCase()) === 0; }); if (i >= 0) mark(i, true); }
  }
  function press(e) { var o = find(e); if (!o) return; if (o.tagName === 'INPUT') { if (owner !== o) open(o); return; } e.preventDefault(); if (owner === o) close(true); else open(o); }

  document.addEventListener('mousedown', function (e) { if (e.button === 0) press(e); }, true);
  // a tap opens it, a scroll that starts on it does not
  document.addEventListener('touchstart', function (e) { touched = find(e) && e.touches.length === 1 ? [e.touches[0].clientX, e.touches[0].clientY] : null; }, { capture: true, passive: true });
  document.addEventListener('touchmove', function (e) { if (touched && Math.hypot(e.touches[0].clientX - touched[0], e.touches[0].clientY - touched[1]) > 10) touched = null; }, { capture: true, passive: true });
  document.addEventListener('touchend', function (e) { if (touched && e.target.tagName === 'SELECT') press(e); touched = null; }, { capture: true, passive: false });
  document.addEventListener('keydown', function (e) {
    var o = find(e); if (!o) return;
    if (owner === o) keys(e); else if (['ArrowDown', 'ArrowUp'].indexOf(e.key) >= 0 || (o.tagName === 'SELECT' && (e.key === 'Enter' || e.key === ' '))) { e.preventDefault(); open(o); }
  }, true);
  document.addEventListener('input', function (e) { if (owner && e.target === owner && isInput()) { fill(); place(); } else if (e.isTrusted && e.target.dataset && e.target.dataset.list) open(e.target); });
  document.addEventListener('pointerdown', function (e) { if (pop && !pop.contains(e.target) && e.target !== owner) close(); }, true);
  document.addEventListener('focusin', function (e) { if (pop && !pop.contains(e.target) && e.target !== owner) close(); });
  window.addEventListener('scroll', function (e) { if (pop && !pop.contains(e.target)) place(); }, true);
  window.addEventListener('resize', place);
  window.addEventListener('blur', function () { if (!document.activeElement || document.activeElement.tagName === 'IFRAME' || window.frameElement) close(); });
})();
