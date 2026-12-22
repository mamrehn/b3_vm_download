/* ================================================================
   B3 Schulportal Styleguide — b3.js
   Version 6.9 · optional, dependency-free behaviors for style.css

   <script src="b3.js" defer></script>

   Everything is wired automatically from markup (ARIA roles, classes,
   data attributes) — no per-app copy-paste of event handlers. Content
   added later: call B3.init(container).

   Public API (window.B3):
     B3.toast(type, message, { duration, action, onClose })   'success'|'error'|'warning'|'info'
     B3.confirm({ title, message, confirmLabel, cancelLabel, danger }) → Promise<boolean>
     B3.menu({ items, x, y | anchor, label, onClose }) → close()   menu built by code
     B3.strings                               built-in words (German), replaceable
     B3.setTheme('system'|'light'|'dark')     persisted in localStorage 'b3-theme'
     B3.getTheme() → 'system'|'light'|'dark'  the stored preference (default 'system')
     B3.validate(form) → boolean              German messages, focus on the first problem
     B3.setFieldError(field, message)         your own checks; '' clears the error
     B3.fmt.date / time / dateTime / number / percent / bytes / duration
     B3.parseNumber('1,5') → 1.5              German or English decimal input
     B3.setCardBox(el, [4, 3, 2, 8])          playful mode: cards per level (PLAYFUL.md)
     B3.celebrate()                           playful mode: one burst of confetti
     B3.init(root)

   Theme preference: 'system' (default, follows prefers-color-scheme
   live), 'light' or 'dark'. <html data-theme> always holds the resolved
   'light'|'dark', so style.css needs no media query. The header button
   [data-b3-theme-toggle] cycles automatisch → hell → dunkel and shows
   the current preference as icon and title. To avoid a flash of the
   wrong theme, put this in <head> before the stylesheet:
     <script>try{var t=localStorage.getItem('b3-theme');document.documentElement.dataset.theme=t==='light'||t==='dark'?t:matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'}catch(e){}</script>
   ================================================================ */
(function () {
  'use strict';

  const ICONS = {
    success: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z',
    error:   'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z',
    warning: 'M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z',
    info:    'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z'
  };

  const svg = (path) =>
    '<svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="currentColor"><path d="' + path + '"/></svg>';

  const store = {
    get(key) { try { return localStorage.getItem(key); } catch (e) { return null; } },
    set(key, value) { try { localStorage.setItem(key, value); } catch (e) { /* private mode */ } }
  };

  /* --- German formats (§ Language): 15.07.2026 · 14:30 Uhr · 1,5 · 87 %.
     Number and unit are joined by a no-break space, so "10 MB" and
     "14:30 Uhr" never break across two lines. */
  const NBSP = '\u00a0';
  const fmt = {
    date: (d) => new Date(d).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }),
    time: (d) => new Date(d).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) + ' Uhr',
    dateTime: (d) => fmt.date(d) + ', ' + fmt.time(d),
    number: (n, digits) => Number(n).toLocaleString('de-DE', digits === undefined ? {} : { minimumFractionDigits: digits, maximumFractionDigits: digits }),
    /* percent(0.87) → "87 %" (pass a fraction, like Intl does) */
    percent: (fraction, digits = 0) => Number(fraction).toLocaleString('de-DE', { style: 'percent', minimumFractionDigits: digits, maximumFractionDigits: digits }),
    bytes: (n) => {
      const units = ['B', 'KB', 'MB', 'GB'];
      let i = 0;
      // Compared as it will be printed: 1 048 575 B are "1,0 MB", not "1.024,0 KB"
      while (Math.round(n * 10) / 10 >= 1024 && i < units.length - 1) { n /= 1024; i++; }
      return fmt.number(n, i === 0 ? 0 : 1) + ' ' + units[i];
    },
    /* duration(5400) → "90:00" — total minutes:seconds, as exam timers count */
    duration: (seconds) => {
      const s = Math.max(0, Math.round(seconds));
      return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
    }
  };

  /* What learners type: "1,5", "1.5", "1.234,5", "2.000.000", "−3" → number
     (NaN if none). A single point is a decimal point: "1.234" → 1.234.
     Only decimal numbers: "0x1F" is NaN, or the question "0x1F in decimal"
     would accept itself as the answer. */
  function parseNumber(text) {
    let t = String(text).trim().replace(/[\s\u00a0\u202f]/g, '').replace(/[−–]/g, '-');
    if (t.includes(',') && t.lastIndexOf('.') > t.lastIndexOf(',')) t = t.replace(/,/g, '');   // 1,234.5
    else if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
    else if (/^[+-]?\d{1,3}(\.\d{3}){2,}$/.test(t)) t = t.replace(/\./g, '');
    return /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(t) ? Number(t) : NaN;
  }

  /* German thousands with one point: "1.234" → 1234, else NaN. For places
     where that reading is certain (a table) or as good as the other one. */
  function parseGrouped(text) {
    const t = String(text).trim().replace(/[−–]/g, '-');
    return /^[+-]?\d{1,3}(\.\d{3})+(,\d+)?$/.test(t) ? Number(t.replace(/\./g, '').replace(',', '.')) : NaN;
  }

  /* --- Built-in words ---------------------------------------------
     German, like every B3 page (§ 3). A page that also runs in another
     language replaces them once, before it shows a toast or menu:
     Object.assign(B3.strings, { toastClose: 'Close message', … })   */
  const strings = {
    themeTitle: 'Farbschema: ',
    themeToggle: 'Farbschema wechseln',
    themeSystem: 'automatisch',
    themeLight: 'hell',
    themeDark: 'dunkel',
    toastClose: 'Meldung schließen',
    confirm: 'Bestätigen',
    cancel: 'Abbrechen',
    resize: 'Höhe ändern',
    copied: 'Kopiert',
    copyFailed: 'Kopieren nicht möglich. Bitte markiere den Text und drücke Strg + C.'
  };

  /* --- Theme ------------------------------------------------------ */
  // Preference 'system' | 'light' | 'dark'; data-theme gets the resolved value.
  const darkQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  const THEMES = ['system', 'light', 'dark'];   // cycle order of the toggle button
  const THEME_LABELS = {
    get system() { return strings.themeSystem; },
    get light() { return strings.themeLight; },
    get dark() { return strings.themeDark; }
  };
  // Line icons (stroke, not fill): half-filled circle, sun, moon
  const THEME_ICONS = {
    system: 'M12 3a9 9 0 1 0 0 18zm0 0a9 9 0 0 1 0 18',
    light: 'M12 5.5v-3m0 19v-3m6.5-6.5h3m-19 0h3m11.1-4.6 2.1-2.1M5.3 18.7l2.1-2.1m0-9.2L5.3 5.3m13.4 13.4-2.1-2.1M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8',
    dark: 'M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5'
  };
  const themeIcon = (preference) =>
    '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path d="' + THEME_ICONS[preference] +
    '" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';

  // A board page keeps its own choice and starts light, whatever the laptop
  // prefers: <html data-theme-key="b3-theme-board" data-theme-default="light">
  const themeKey = document.documentElement.dataset.themeKey || 'b3-theme';
  const themeDefault = THEMES.includes(document.documentElement.dataset.themeDefault) ? document.documentElement.dataset.themeDefault : 'system';

  function getTheme() {
    const stored = store.get(themeKey);
    return THEMES.includes(stored) ? stored : themeDefault;
  }

  function resolveTheme(preference) {
    if (preference === 'light' || preference === 'dark') return preference;
    return darkQuery && darkQuery.matches ? 'dark' : 'light';
  }

  function applyTheme(preference) {
    const theme = resolveTheme(preference);
    document.documentElement.setAttribute('data-theme', theme);
    // Not a two-state toggle: no aria-pressed; the title names the current mode
    document.querySelectorAll('[data-b3-theme-toggle]').forEach((btn) => {
      btn.innerHTML = themeIcon(preference);
      btn.title = strings.themeTitle + THEME_LABELS[preference];
      btn.setAttribute('aria-label', strings.themeToggle);
      btn.removeAttribute('aria-pressed');
    });
  }

  function setTheme(preference) {
    if (!THEMES.includes(preference)) preference = 'system';
    store.set(themeKey, preference);
    applyTheme(preference);
  }

  // Follow the operating system live while the preference is 'system'
  darkQuery?.addEventListener?.('change', () => { if (getTheme() === 'system') applyTheme('system'); });
  // … and the choice made in another tab of the same app
  addEventListener('storage', (e) => { if (e.key === themeKey || e.key === null) applyTheme(getTheme()); });

  /* --- Toasts ----------------------------------------------------- */
  // The open modal dialog on top, if any. While one is open, everything
  // outside it is inert — top-layer popovers included — so a toast with an
  // action („Rückgängig“) must live INSIDE the dialog to stay clickable.
  function topModal() {
    let found = null;
    document.querySelectorAll('dialog[open]').forEach((d) => {
      try { if (d.matches(':modal')) found = d; } catch { found = d; }
    });
    return found;
  }

  function showRegion(region) {
    if (!region.popover) return;
    // Re-show on every toast: the newest top-layer entry is painted on top
    if (region.matches(':popover-open')) region.hidePopover();
    region.showPopover();
  }

  // The region lives in the open modal on top, else in <body>. Moving it
  // takes it out of the top layer, so it is shown again while it holds
  // toasts. Kept by reference: a page may remove a closed dialog — with the
  // region still inside — before the region has moved out.
  let regionEl = null;

  function hostRegion(region) {
    const host = topModal() || document.body;
    if (region.parentElement === host) return;
    host.appendChild(region);
    if (region.childElementCount) showRegion(region);
  }

  function toastRegion() {
    let region = regionEl || document.querySelector('.toast-region');
    if (!region) {
      region = document.createElement('div');
      region.className = 'toast-region';
      region.setAttribute('role', 'status');
      region.setAttribute('aria-live', 'polite');
      // In the top layer, so a toast is painted over an open modal dialog
      if (typeof region.showPopover === 'function') region.popover = 'manual';
      document.body.appendChild(region);
    }
    if (regionEl !== region) {
      regionEl = region;
      // Follow modal dialogs as they open and close: a toast that is
      // already showing moves into a dialog opened after it (outside, it
      // would sit dimmed and inert behind the backdrop) and back out when
      // the dialog closes — even if the page then removes the dialog.
      if (typeof MutationObserver === 'function') {
        new MutationObserver(() => hostRegion(region))
          .observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['open'] });
      }
    }
    hostRegion(region);
    showRegion(region);
    return region;
  }

  /* options: { duration, action: { label, onClick }, onClose }
     Returns the toast element; el.dismiss() takes it away early.
     onClose runs once, however the toast leaves (time, ×, action,
     dismiss) — e.g. to make a change final once „Rückgängig“ is gone. */
  function toast(type, message, options = {}) {
    const kind = ICONS[type] ? type : 'info';
    const el = document.createElement('div');
    el.className = 'toast ' + kind;
    if (kind === 'error') el.setAttribute('role', 'alert');
    el.innerHTML = svg(ICONS[kind]) + '<span></span>' +
      '<button type="button" class="toast-close">×</button>';
    el.querySelector('span').textContent = message;
    const closeButton = el.querySelector('.toast-close');
    closeButton.setAttribute('aria-label', strings.toastClose);
    let timer = 0;
    let closed = false;
    let cameFrom = null;   // where the keyboard was before it entered the toast
    el.addEventListener('focusin', (e) => { if (!el.contains(e.relatedTarget)) cameFrom = e.relatedTarget; });
    const dismiss = () => {
      if (closed) return;
      closed = true;
      clearTimeout(timer);
      const hadFocus = el.contains(document.activeElement);
      el.remove();
      if (hadFocus) cameFrom?.focus({ preventScroll: true });
      options.onClose?.();
    };
    el.dismiss = dismiss;
    if (options.action) {
      const action = document.createElement('button');
      action.type = 'button';
      action.className = 'toast-action';
      action.textContent = options.action.label;
      action.addEventListener('click', () => { options.action.onClick?.(); dismiss(); });
      el.insertBefore(action, closeButton);
    }
    closeButton.addEventListener('click', dismiss);
    toastRegion().appendChild(el);
    // Errors stay until dismissed; everything else leaves after 5 s (8 s
    // with an action, so there is time to take it) — but not while someone
    // is reading it (pointer over it, focus in it).
    const duration = options.duration ?? (kind === 'error' ? 0 : options.action ? 8000 : 5000);
    if (duration > 0) {
      timer = setTimeout(dismiss, duration);
      const hold = () => clearTimeout(timer);
      const release = (e) => {
        clearTimeout(timer);
        // Leaving with the pointer while the focus is still inside (or the other way round) keeps it
        if (e.type === 'mouseleave' ? el.contains(document.activeElement) : el.contains(e.relatedTarget) || el.matches(':hover')) return;
        timer = setTimeout(dismiss, 2000);
      };
      el.addEventListener('mouseenter', hold);
      el.addEventListener('focusin', hold);
      el.addEventListener('mouseleave', release);
      el.addEventListener('focusout', release);
    }
    return el;
  }

  /* --- Menu from code ----------------------------------------------
     For menus a script decides on: a right click on the stage, a list
     that depends on the selection. Same .menu markup and keys as the
     popover menus of § 6.6.
       B3.menu({ items: [{ label, icon, danger, disabled, onSelect }, { separator: true }],
                 x, y,            // at the pointer (context menu) — or
                 anchor,          // under a button (aria-expanded is kept)
                 label, onClose }) → close()
     Calling it again with the same anchor while open closes it (toggle). */
  let openMenu = null;
  function menuFromCode({ items = [], x = 0, y = 0, anchor = null, label = '', onClose } = {}) {
    if (openMenu) {
      const sameAnchor = anchor && openMenu.anchor === anchor;
      openMenu.close(false);
      if (sameAnchor) return () => {};
    }
    const menu = document.createElement('div');
    menu.className = 'menu';
    menu.setAttribute('role', 'menu');
    if (label) menu.setAttribute('aria-label', label);
    const canPopover = typeof menu.showPopover === 'function';
    if (canPopover) menu.popover = 'manual';   // top layer, above dialogs; dismissal is ours
    for (const item of items) {
      if (item.separator) {
        const hr = document.createElement('hr');
        hr.className = 'menu-separator';
        menu.appendChild(hr);
        continue;
      }
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'menu-item' + (item.danger ? ' danger' : '');
      b.setAttribute('role', 'menuitem');
      b.disabled = !!item.disabled;
      if (item.icon) b.innerHTML = svg(item.icon);
      b.append(item.label);
      // Activating an item returns focus to the opener first (APG menu
      // pattern), so a dialog the item opens restores focus there too.
      b.addEventListener('click', () => { close(true); item.onSelect?.(); });
      menu.appendChild(b);
    }
    // SVG elements can hold focus too (e.g. devices on a diagram canvas).
    const active = document.activeElement;
    // What the menu belongs to: it closes when that scrolls away, but not
    // when something else scrolls (a log that keeps running in the dock).
    const origin = anchor || document.elementFromPoint(x, y);
    const onScroll = (e) => { if (e.target.contains(origin)) close(false); };
    const returnFocus = anchor || (active instanceof HTMLElement || active instanceof SVGElement ? active : null);
    let closed = false;
    const outside = (e) => { if (!menu.contains(e.target) && !(anchor && anchor.contains(e.target))) close(false); };
    function close(restoreFocus) {
      if (closed) return;
      closed = true;
      document.removeEventListener('pointerdown', outside, true);
      removeEventListener('resize', onResize);
      removeEventListener('scroll', onScroll, true);
      if (canPopover && menu.matches(':popover-open')) menu.hidePopover();
      menu.remove();
      anchor?.setAttribute('aria-expanded', 'false');
      if (openMenu && openMenu.menu === menu) openMenu = null;
      if (restoreFocus) returnFocus?.focus();
      onClose?.();
    }
    const onResize = () => close(false);
    document.body.appendChild(menu);
    if (canPopover) menu.showPopover(); else menu.style.display = 'flex';
    const m = menu.getBoundingClientRect();
    const gap = 4;
    let left = x, top = y;
    if (anchor) {
      const r = anchor.getBoundingClientRect();
      left = r.left;
      top = r.bottom + gap;
      if (top + m.height > innerHeight - 8 && r.top - gap - m.height > 8) top = r.top - gap - m.height;
      if (left + m.width > innerWidth - 8) left = r.right - m.width;
      anchor.setAttribute('aria-haspopup', 'menu');
      anchor.setAttribute('aria-expanded', 'true');
    } else {
      if (left + m.width > innerWidth - 8) left = x - m.width;
      if (top + m.height > innerHeight - 8) top = y - m.height;
    }
    menu.style.left = Math.max(8, left) + 'px';
    menu.style.top = Math.max(8, top) + 'px';
    const list = () => [...menu.querySelectorAll('.menu-item:not([disabled])')];
    menu.addEventListener('keydown', (e) => {
      const all = list();
      const i = all.indexOf(document.activeElement);
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); return; }
      if (e.key === 'Tab') { close(true); return; }
      const keys = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: all.length - 1 };
      if (!(e.key in keys)) return;
      e.preventDefault();
      all[(keys[e.key] + all.length) % all.length]?.focus();
    });
    setTimeout(() => {
      if (closed) return;
      document.addEventListener('pointerdown', outside, true);
      addEventListener('resize', onResize);
      addEventListener('scroll', onScroll, { capture: true, passive: true });
    }, 0);
    list()[0]?.focus();
    openMenu = { menu, anchor, close };
    return () => close(false);
  }

  /* --- Confirm dialog -------------------------------------------- */
  let uid = 0;
  function confirmDialog({ title, message, confirmLabel = strings.confirm, cancelLabel = strings.cancel, danger = false }) {
    return new Promise((resolve) => {
      const dialog = document.createElement('dialog');
      dialog.className = 'modal';
      const id = 'b3-confirm-' + (++uid);
      dialog.setAttribute('aria-labelledby', id);
      dialog.innerHTML =
        '<div class="modal-header"><h2 class="modal-title" id="' + id + '"></h2></div>' +
        '<p></p>' +
        '<form method="dialog" class="modal-footer">' +
        '<button class="btn secondary" value="cancel"></button>' +
        '<button class="btn ' + (danger ? 'danger' : 'primary') + '" value="ok"></button>' +
        '</form>';
      dialog.querySelector('.modal-title').textContent = title;
      dialog.querySelector('p').textContent = message;
      dialog.querySelector('[value="cancel"]').textContent = cancelLabel;
      dialog.querySelector('[value="ok"]').textContent = confirmLabel;
      dialog.addEventListener('close', () => {
        resolve(dialog.returnValue === 'ok');
        dialog.remove();
      });
      document.body.appendChild(dialog);
      dialog.showModal();
      dialog.querySelector('[value="cancel"]').focus(); // safe default for binding actions
    });
  }

  /* --- Wiring ----------------------------------------------------- */
  const wired = new WeakSet();
  const once = (el) => (wired.has(el) ? false : (wired.add(el), true));
  // Alt + ← is "back" in the browser, not "previous tab"
  const withModifier = (e) => e.ctrlKey || e.altKey || e.metaKey;

  function initTabs(root) {
    root.querySelectorAll('[role="tablist"]').forEach((tablist) => {
      if (!once(tablist)) return;
      const tabs = [...tablist.querySelectorAll('[role="tab"]')];
      const show = (tab) => {
        tabs.forEach((t) => {
          const selected = t === tab;
          t.setAttribute('aria-selected', String(selected));
          t.tabIndex = selected ? 0 : -1;
          const panel = document.getElementById(t.getAttribute('aria-controls'));
          if (panel) panel.hidden = !selected;
        });
      };
      const select = (tab, focus) => {
        show(tab);
        if (focus) tab.focus();
        tablist.dispatchEvent(new CustomEvent('b3:change', { detail: { tab }, bubbles: true }));
      };
      // Markup without tabindex or hidden works too: one tab stop, one panel
      if (tabs.length) show(tabs.find((t) => t.getAttribute('aria-selected') === 'true') || tabs[0]);
      tabs.forEach((tab, i) => {
        tab.addEventListener('click', () => select(tab, false));
        tab.addEventListener('keydown', (e) => {
          if (withModifier(e)) return;
          const keys = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 };
          if (!(e.key in keys)) return;
          e.preventDefault();
          select(tabs[(keys[e.key] + tabs.length) % tabs.length], true);
        });
      });
    });
  }

  function initToggles(root) {
    // Segmented control and self-rating: exactly one pressed
    root.querySelectorAll('.segmented, .level-choice, .certainty-choice').forEach((group) => {
      if (!once(group)) return;
      group.addEventListener('click', (e) => {
        const btn = e.target.closest('button');
        if (!btn || !group.contains(btn)) return;
        group.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
        group.dispatchEvent(new CustomEvent('b3:change', { detail: { value: btn.value || btn.textContent.trim() }, bubbles: true }));
      });
    });
    // Filter pills: independent toggles (single choice inside [data-single])
    root.querySelectorAll('button.pill[aria-pressed]').forEach((pill) => {
      if (!once(pill)) return;
      pill.addEventListener('click', () => {
        const group = pill.closest('[data-single]');
        if (group) group.querySelectorAll('button.pill[aria-pressed]').forEach((p) => p.setAttribute('aria-pressed', String(p === pill)));
        else pill.setAttribute('aria-pressed', String(pill.getAttribute('aria-pressed') !== 'true'));
        pill.dispatchEvent(new CustomEvent('b3:change', { bubbles: true }));
      });
    });
    // Removable tags
    root.querySelectorAll('.pill .remove-btn').forEach((btn) => {
      if (!once(btn)) return;
      btn.addEventListener('click', () => {
        const pill = btn.closest('.pill');
        const all = [...(pill.parentElement?.querySelectorAll('.pill .remove-btn') || [])];
        const i = all.indexOf(btn);
        const next = all[i + 1] || all[i - 1];
        const hadFocus = pill.contains(document.activeElement);
        pill.dispatchEvent(new CustomEvent('b3:remove', { detail: { text: pill.firstChild?.textContent.trim() ?? '' }, bubbles: true }));
        pill.remove();
        if (hadFocus) next?.focus();   // the keyboard stays in the list
      });
    });
    // Theme button: cycles automatisch → hell → dunkel (v6.2 markup with the moon icon works too)
    root.querySelectorAll('[data-b3-theme-toggle]').forEach((btn) => {
      if (!once(btn)) return;
      btn.addEventListener('click', () => setTheme(THEMES[(THEMES.indexOf(getTheme()) + 1) % THEMES.length]));
    });
    applyTheme(getTheme());
    // Dialog openers: <button data-open-dialog="id">
    root.querySelectorAll('[data-open-dialog]').forEach((btn) => {
      if (!once(btn)) return;
      btn.addEventListener('click', () => document.getElementById(btn.dataset.openDialog)?.showModal());
    });
  }

  /* Dropdown menus: native popover; we position and add arrow keys. */
  function initMenus(root) {
    root.querySelectorAll('.menu[popover]').forEach((menu) => {
      if (!once(menu)) return;
      const items = () => [...menu.querySelectorAll('.menu-item:not([disabled])')];
      menu.addEventListener('toggle', (e) => {
        const invoker = document.querySelector('[popovertarget="' + menu.id + '"]');
        invoker?.setAttribute('aria-expanded', String(e.newState === 'open'));
        if (e.newState !== 'open' || !invoker) return;
        const r = invoker.getBoundingClientRect();
        const m = menu.getBoundingClientRect();
        const gap = 4;
        let top = r.bottom + gap;
        if (top + m.height > innerHeight - 8 && r.top - gap - m.height > 8) top = r.top - gap - m.height;
        let left = r.left;
        if (left + m.width > innerWidth - 8) left = Math.max(8, r.right - m.width);
        menu.style.top = top + 'px';
        menu.style.left = left + 'px';
        items()[0]?.focus();
      });
      menu.addEventListener('keydown', (e) => {
        const list = items();
        const i = list.indexOf(document.activeElement);
        if (e.key === 'Tab') { menu.hidePopover(); return; }   // focus returns to the button, Tab moves on
        const keys = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: list.length - 1 };
        if (!(e.key in keys)) return;
        e.preventDefault();
        list[(keys[e.key] + list.length) % list.length]?.focus();
      });
      menu.addEventListener('click', (e) => {
        if (e.target.closest('.menu-item')) menu.hidePopover();
      });
    });
    // Close open menus when their button scrolls away (positions are fixed to
    // the viewport). Menus from B3.menu() are 'manual' and close themselves:
    // hiding them from here would leave them in the page, half open.
    if (!wired.has(document)) {
      wired.add(document);
      addEventListener('scroll', (e) => document.querySelectorAll('.menu[popover]:not([popover="manual"])').forEach((m) => {
        if (!m.matches(':popover-open')) return;
        const invoker = document.querySelector('[popovertarget="' + m.id + '"]');
        if (!invoker || e.target.contains(invoker)) m.hidePopover();
      }), { capture: true, passive: true });
    }
  }

  // Without the clipboard API (a page served over plain http in the school
  // network) the old way still works: select a hidden field and copy it.
  function copyBySelection(text) {
    const active = document.activeElement;
    const area = document.createElement('textarea');
    area.value = text;
    area.readOnly = true;
    area.className = 'visually-hidden';
    (topModal() || document.body).appendChild(area);
    area.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { /* not allowed */ }
    area.remove();
    active?.focus?.({ preventScroll: true });
    return ok;
  }

  const copyNotes = new WeakMap();   // element → what it showed before "Kopiert"

  function copyText(text, feedbackEl, button) {
    const done = () => {
      const target = feedbackEl || button;
      if (!target) return;
      // A second click while "Kopiert" is showing must not take it for the label
      const note = copyNotes.get(target) || { before: [...target.childNodes] };
      clearTimeout(note.timer);
      copyNotes.set(target, note);
      target.replaceChildren(strings.copied);
      note.timer = setTimeout(() => { target.replaceChildren(...note.before); copyNotes.delete(target); }, 2000);
    };
    const other = () => (copyBySelection(text) ? done() : toast('error', strings.copyFailed));
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(done, other);
    else other();
  }

  function initCopy(root) {
    // <button data-copy="#selector"> or data-copy="literal text"
    root.querySelectorAll('[data-copy]').forEach((btn) => {
      if (!once(btn)) return;
      btn.addEventListener('click', () => {
        const ref = btn.dataset.copy;
        let target = null;
        try { target = ref.startsWith('#') ? document.querySelector(ref) : null; } catch (e) { /* not a selector */ }
        const text = target ? (target.value ?? target.textContent) : ref;
        copyText(text.trim(), btn.closest('.copy-field')?.querySelector('.copy-feedback'), btn);
      });
    });
    root.querySelectorAll('.code-figure .code-copy').forEach((btn) => {
      if (!once(btn)) return;
      btn.addEventListener('click', () => copyText(btn.closest('.code-figure').querySelector('pre').textContent, null, btn));
    });
  }

  function initForms(root) {
    // Range slider → <output for="id">, optional data-unit=" %".
    // data-b3-output="manual": the app writes the output itself (a slider
    // over steps or a log scale shows a mapped value, not its index).
    root.querySelectorAll('input.range-slider').forEach((input) => {
      if (!once(input) || input.dataset.b3Output === 'manual') return;
      const out = root.querySelector('output[for~="' + input.id + '"]') || document.querySelector('output[for~="' + input.id + '"]');
      if (!out) return;
      const unit = input.dataset.unit ?? '';
      const render = () => { out.textContent = fmt.number(input.value) + unit; };
      input.addEventListener('input', render);
      input.form?.addEventListener('reset', () => setTimeout(render));   // the value is set back after the event
      render();
    });
    // Upload zone: drag highlight + hand dropped files to the input
    root.querySelectorAll('.upload-zone').forEach((zone) => {
      if (!once(zone)) return;
      const input = zone.querySelector('input[type="file"]');
      ['dragenter', 'dragover'].forEach((ev) => zone.addEventListener(ev, (e) => { e.preventDefault(); zone.classList.add('dragover'); }));
      ['dragleave', 'dragend', 'drop'].forEach((ev) => zone.addEventListener(ev, (e) => {
        e.preventDefault();
        if (ev === 'dragleave' && zone.contains(e.relatedTarget)) return;   // only onto the icon or the text
        zone.classList.remove('dragover');
      }));
      zone.addEventListener('drop', (e) => {
        if (!input || input.disabled || !e.dataTransfer?.files.length) return;
        let { files } = e.dataTransfer;
        if (!input.multiple && files.length > 1) {   // a field for one file takes the first one
          const one = new DataTransfer();
          one.items.add(files[0]);
          files = one.files;
        }
        input.files = files;
        input.dispatchEvent(new Event('change', { bubbles: true }));
      });
    });
  }

  /* Quiz: <div class="quiz-options" data-quiz> with <button class="quiz-option" data-correct="true">,
     a sibling <div data-correct-text="…" data-incorrect-text="…"> for the feedback and an
     optional sibling <button data-quiz-reset> ("Nochmal versuchen"), shown once answered. */
  function initQuiz(root) {
    root.querySelectorAll('.quiz-options[data-quiz]').forEach((group) => {
      if (!once(group)) return;
      const slot = group.parentElement.querySelector('[data-correct-text]');
      const retry = group.parentElement.querySelector('[data-quiz-reset]');
      // The live region is there before the text: only then it is read out reliably
      slot?.setAttribute('role', 'status');
      if (retry) {
        retry.hidden = true;
        retry.addEventListener('click', () => {
          group.querySelectorAll('.quiz-option').forEach((o) => { o.disabled = false; o.classList.remove('correct', 'incorrect'); });
          if (slot) slot.innerHTML = '';
          retry.hidden = true;
          group.querySelector('.quiz-option')?.focus();
        });
      }
      group.addEventListener('click', (e) => {
        const chosen = e.target.closest('.quiz-option');
        if (!chosen || chosen.disabled) return;
        const right = chosen.dataset.correct === 'true';
        const hadFocus = group.contains(document.activeElement);
        group.querySelectorAll('.quiz-option').forEach((o) => {
          o.disabled = true;
          if (o.dataset.correct === 'true') o.classList.add('correct');
        });
        if (!right) chosen.classList.add('incorrect');
        if (slot) {
          slot.innerHTML = '';
          const fb = document.createElement('div');
          fb.className = 'quiz-feedback ' + (right ? 'correct' : 'incorrect');
          fb.innerHTML = '<span aria-hidden="true">' + (right ? '✓' : '✗') + '</span><div><strong></strong> <span></span></div>';
          fb.querySelector('strong').textContent = right ? 'Richtig.' : 'Noch nicht.';
          // :scope, or "div span" finds the mark: fb is a div itself
          fb.querySelector(':scope > div > span').textContent = (right ? slot.dataset.correctText : slot.dataset.incorrectText) || '';
          slot.appendChild(fb);
          // The options are disabled now; the keyboard goes on from the feedback
          if (hadFocus) { fb.tabIndex = -1; fb.focus({ preventScroll: true }); }
        }
        if (retry) retry.hidden = false;
        group.dispatchEvent(new CustomEvent('b3:answer', { detail: { correct: right, option: chosen }, bubbles: true }));
      });
    });
  }

  /* Checked exercise: <form data-exercise> with fields carrying data-answer
     (several accepted answers: "GPIO 17|17"; numbers may add data-tolerance).
     Marks .input-unit / .match-row as .correct / .incorrect and writes the
     result into [data-exercise-result]. Empty fields stay open, unmarked. */
  function initExercises(root) {
    root.querySelectorAll('form[data-exercise]').forEach((form) => {
      if (!once(form)) return;
      const result = form.querySelector('[data-exercise-result]');
      const fields = () => [...form.querySelectorAll('[data-answer]')];
      const box = (field) => field.closest('.input-unit, .match-row') || field;
      const unmark = (field) => { box(field).classList.remove('correct', 'incorrect'); field.removeAttribute('aria-invalid'); };
      const isRight = (field) => {
        const given = field.value.trim();
        return field.dataset.answer.split('|').some((answer) => {
          const want = parseNumber(answer);
          if (!Number.isNaN(want) && field.tagName !== 'SELECT') {
            const tolerance = parseNumber(field.dataset.tolerance ?? '0') || 0;
            // "1.000" may mean 1 or, the German way, 1000: either reading counts
            return [parseNumber(given), parseGrouped(given)].some((n) => Math.abs(n - want) <= tolerance + 1e-9);
          }
          return given.toLowerCase() === answer.trim().toLowerCase();
        });
      };
      form.noValidate = true;
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        let correct = 0, open = 0;
        const all = fields();
        all.forEach((field) => {
          unmark(field);
          if (!field.value.trim()) { open++; return; }   // selects start with <option value="">Bitte wählen</option>
          const right = isRight(field);
          if (right) correct++;
          else field.setAttribute('aria-invalid', 'true');
          box(field).classList.add(right ? 'correct' : 'incorrect');
        });
        if (result) {
          const done = correct === all.length;
          let text = correct + ' von ' + all.length + ' richtig';
          text += open ? ', ' + open + ' noch offen.' : '.';
          const why = done ? result.dataset.correctText : result.dataset.incorrectText;
          result.textContent = text + (why ? ' ' + why : '');
        }
        form.dispatchEvent(new CustomEvent('b3:check', { detail: { correct, open, total: all.length }, bubbles: true }));
      });
      // A changed answer is no longer the checked one
      const edited = (e) => { if (e.target.matches?.('[data-answer]')) unmark(e.target); };
      form.addEventListener('input', edited);
      form.addEventListener('change', edited);
      form.addEventListener('reset', () => { fields().forEach(unmark); if (result) result.textContent = ''; });
    });
  }

  /* --- Playful mode (play.css, PLAYFUL.md) ------------------------ */

  /* Question with one or more right answers: <form data-answers> holding
     .answer rows (checkboxes, right ones with data-correct) and an empty
     <div class="verdict" role="status">. On submit every row gets its
     state and its word, the verdict says how many were right. Elements
     with data-after-check stay hidden until then (explanations, "Weiter"),
     the submit button goes. Ticking everything does not help: an extra
     tick takes one found answer away. Fires b3:answer with detail.correct,
     .state ('right' | 'partly' | 'not-yet'), .found, .missed, .extra. */
  // Words state facts about the option, never about the student: the same
  // „deine Wahl“ for a right and a wrong choice, the mark tells them apart.
  const ANSWER_NOTES = {
    found: ['3 tick', 'deine Wahl', 'richtig'],
    missed: ['', 'auch richtig'],
    extra: ['0 lens', 'deine Wahl', 'nicht richtig']
  };
  const VERDICTS = {
    right: ['3 tick', 'Richtig'],
    partly: ['1', 'Teilweise richtig'],
    'not-yet': ['0 lens', 'Noch nicht richtig']
  };

  function levelMark(spec, extra = '', label = '') {
    const [level, sign = ''] = spec.split(' ');
    const mark = document.createElement('span');
    mark.className = ['level', sign, extra].filter(Boolean).join(' ');
    mark.dataset.level = level;
    if (label) {
      mark.setAttribute('role', 'img');
      mark.setAttribute('aria-label', label);
    } else {
      mark.setAttribute('aria-hidden', 'true');
    }
    return mark;
  }

  function initAnswers(root) {
    root.querySelectorAll('form[data-answers]').forEach((form) => {
      if (!once(form)) return;
      const rows = () => [...form.querySelectorAll('.answer')];
      const later = () => form.querySelectorAll('[data-after-check]');
      const submit = form.querySelector('[type="submit"]');
      const verdict = form.querySelector('.verdict');
      const ticked = () => rows().some((row) => row.querySelector('input').checked);
      const ready = () => { if (submit) submit.disabled = !ticked(); };
      later().forEach((el) => { el.hidden = true; });
      ready();
      form.addEventListener('change', ready);
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        if (form.dataset.checked || !ticked()) return;
        form.dataset.checked = 'true';
        const count = { found: 0, missed: 0, extra: 0 };
        rows().forEach((row) => {
          const input = row.querySelector('input');
          const right = input.hasAttribute('data-correct');
          const state = right ? (input.checked ? 'found' : 'missed') : input.checked ? 'extra' : 'quiet';
          row.dataset.state = state;
          input.disabled = true;
          if (state === 'quiet') return;
          count[state]++;
          const [mark, word, label] = ANSWER_NOTES[state];
          const note = document.createElement('span');
          note.className = 'answer-note';
          if (mark) note.append(levelMark(mark, '', label));
          note.append(word);
          row.append(note);
        });
        // Out of everything right or ticked: one tick too many shows too, so
        // the count is only full when the answer is perfect
        const counted = count.found + count.missed + count.extra;
        const state = !count.missed && !count.extra ? 'right' : count.found > count.extra ? 'partly' : 'not-yet';
        if (verdict) {
          const title = document.createElement('span');
          title.className = 'verdict-title';
          title.textContent = VERDICTS[state][1];
          verdict.dataset.state = state;
          verdict.replaceChildren(levelMark(VERDICTS[state][0], 'large'), title);
          // Only for partly right: "Richtig" says it all, "0 von 3" only discourages
          if (state === 'partly') {
            const detail = document.createElement('span');
            detail.className = 'verdict-detail';
            detail.textContent = count.found + ' von ' + counted + ' richtig ausgewählt';
            verdict.append(detail);
          }
        }
        // The keyboard goes on where the hidden button was
        const hadFocus = submit && (document.activeElement === submit || form.contains(document.activeElement));
        if (submit) submit.hidden = true;
        later().forEach((el) => { el.hidden = false; });
        if (hadFocus) form.querySelector('button[data-after-check]')?.focus({ preventScroll: true });
        form.dispatchEvent(new CustomEvent('b3:answer', { detail: { correct: state === 'right', state, ...count }, bubbles: true }));
      });
    });
  }

  /* Card box: <div class="card-box" data-card-box="4,3,2,8"></div>.
     B3.setCardBox(el, counts) draws it again; only new cards drop in. */
  const LEVEL_WORDS = ['Üben', 'Wackelt', 'Fast', 'Sitzt'];

  function setCardBox(box, given) {
    const counts = LEVEL_WORDS.map((_, i) => given[i] || 0);
    const before = box.b3Counts || [0, 0, 0, 0];
    box.setAttribute('role', 'img');
    box.setAttribute('aria-label', 'Karteikasten: ' + LEVEL_WORDS.map((word, i) => word + ' ' + counts[i]).join(', '));
    box.replaceChildren(...LEVEL_WORDS.map((word, level) => {
      const part = document.createElement('div');
      part.className = 'card-box-part';
      part.dataset.level = String(level);
      const cards = document.createElement('div');
      cards.className = 'card-box-cards';
      const count = counts[level];
      // Up to 12 single cards; more become bundles of ten plus the rest. From
      // 100 on only bundles are drawn: the number below is the exact one.
      const tens = count > 12 ? Math.min(15, Math.floor(count / 10)) : 0;
      const singles = count < 100 ? count - tens * 10 : 0;
      const fresh = Math.max(0, singles - Math.max(0, before[level] - tens * 10));
      for (let i = 0; i < singles; i++) {
        const card = document.createElement('i');
        if (i < fresh) card.style.animationDelay = (fresh - 1 - i) * 45 + 'ms';   // the top card lands last
        else card.style.animation = 'none';
        cards.append(card);
      }
      for (let i = 0; i < tens; i++) {
        const bundle = document.createElement('i');
        bundle.className = 'ten';
        bundle.style.animation = 'none';
        cards.append(bundle);
      }
      const label = document.createElement('div');
      label.className = 'card-box-label';
      const number = document.createElement('b');
      number.textContent = fmt.number(count);
      label.append(word, number);
      part.append(cards, label);
      return part;
    }));
    box.b3Counts = counts;
  }

  function initCardBoxes(root) {
    root.querySelectorAll('[data-card-box]').forEach((box) => {
      if (once(box)) setCardBox(box, box.dataset.cardBox.split(',').map((n) => parseInt(n, 10) || 0));
    });
  }

  /* One burst, about two seconds, then it is gone. Nothing happens with
     reduced motion: the words on the page already say what was reached. */
  function celebrate() {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || document.querySelector('.confetti')) return;
    const layer = document.createElement('div');
    layer.className = 'confetti';
    layer.setAttribute('aria-hidden', 'true');
    const { innerWidth: w, innerHeight: h } = window;
    const flights = Array.from({ length: 70 }, () => {
      const piece = document.createElement('i');
      layer.append(piece);
      const x = w / 2 + (Math.random() - 0.5) * w * 0.3;
      const dx = (Math.random() - 0.5) * w * 0.8;
      const up = h * (0.35 + Math.random() * 0.4);
      const turn = (Math.random() - 0.5) * 1400;
      const at = (px, py, deg) => 'translate(' + px + 'px,' + py + 'px) rotate(' + deg + 'deg)';
      return [piece, [
        { transform: at(x, h, 0), opacity: 1, easing: 'cubic-bezier(0.1, 0.8, 0.4, 1)' },
        { transform: at(x + dx * 0.7, h - up, turn * 0.5), opacity: 1, offset: 0.4, easing: 'cubic-bezier(0.5, 0, 0.8, 0.6)' },
        { transform: at(x + dx, h + 20, turn), opacity: 0.6 }
      ]];
    });
    document.body.append(layer);
    const runs = flights.map(([piece, frames]) => piece.animate(frames, { duration: 1700 + Math.random() * 700, fill: 'both' }).finished);
    Promise.allSettled(runs).then(() => layer.remove());
  }

  /* Sortable tables: <table data-sortable>, sortable columns carry
     <th aria-sort="none"><button class="sort-btn">…</button></th>.
     Understands German numbers ("1,5", "1.234", "46 / 50", "87 %"), dates
     ("15.07.2026", "15.07.26", "15.07.") and IPv4 addresses, with or without
     "/24"; a cell may give its own key with data-sort="…".
     Empty cells and "–" always go last. */
  function sortKey(cell) {
    const text = (cell?.dataset.sort ?? cell?.textContent ?? '').trim();
    if (!text || /^[–—-]$/.test(text)) return { empty: true, text };
    const time = (year, d) => new Date(year, d[2] - 1, +d[1], +(d[4] || 0), +(d[5] || 0)).getTime();
    const d = /^(\d{1,2})\.(\d{1,2})\.(\d{4})?(?!\d)(?:,?\s+(\d{1,2}):(\d{2}))?/.exec(text);
    if (d) return { num: time(+(d[3] || 2000), d), text };   // no year: all in the same (leap) year
    const short = /^(\d{2})\.(\d{2})\.(\d{2})(?![\d.])(?:,?\s+(\d{1,2}):(\d{2}))?/.exec(text);
    if (short) return { num: time(2000 + +short[3], short), text };
    const ip = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?:\/(\d{1,2}))?$/.exec(text);
    if (ip && ip.slice(1, 5).every((part) => part <= 255)) {
      return { num: ip.slice(1, 5).reduce((sum, part) => sum * 256 + +part, 0) + (ip[5] || 0) / 100, text };
    }
    const n = /^[+\-−–]?\s*\d[\d.]*(?:,\d+)?/.exec(text);
    if (n) {
      const grouped = parseGrouped(n[0]);
      const num = Number.isNaN(grouped) ? parseNumber(n[0]) : grouped;
      if (!Number.isNaN(num)) return { num, text };   // "3.2.1" is text, compared part by part
    }
    return { text };
  }

  const collator = new Intl.Collator('de', { numeric: true, sensitivity: 'base' });

  function initSort(root) {
    root.querySelectorAll('table[data-sortable]').forEach((table) => {
      if (!once(table)) return;
      const headers = [...table.querySelectorAll('thead th')].filter((th) => th.querySelector('.sort-btn'));
      headers.forEach((th) => {
        if (!th.hasAttribute('aria-sort')) th.setAttribute('aria-sort', 'none');
        th.querySelector('.sort-btn').addEventListener('click', () => {
          const direction = th.getAttribute('aria-sort') === 'ascending' ? 'descending' : 'ascending';
          const sign = direction === 'ascending' ? 1 : -1;
          headers.forEach((h) => h.setAttribute('aria-sort', h === th ? direction : 'none'));
          [...table.tBodies].forEach((tbody) => {
            const rows = [...tbody.rows].map((row) => ({ row, key: sortKey(row.cells[th.cellIndex]) }));
            rows.sort((a, b) => {
              if (a.key.empty || b.key.empty) return (a.key.empty ? 1 : 0) - (b.key.empty ? 1 : 0);
              const an = a.key.num !== undefined, bn = b.key.num !== undefined;
              if (an && bn && a.key.num !== b.key.num) return sign * (a.key.num - b.key.num);
              if (an !== bn) return an ? -1 : 1;
              return sign * collator.compare(a.key.text, b.key.text);
            });
            rows.forEach(({ row }) => tbody.appendChild(row));
          });
          table.dispatchEvent(new CustomEvent('b3:sort', { detail: { column: th.cellIndex, direction }, bubbles: true }));
        });
      });
    });
  }

  /* Wide tables and code scroll sideways. Without a focus stop they cannot
     be scrolled by keyboard (WCAG 2.1.1), so an overflowing box gets one. */
  const scrollWatch = window.ResizeObserver ? new ResizeObserver((entries) => entries.forEach((e) => {
    const box = e.target.closest('.table-scroll, pre.code-block');
    if (box) syncScrollBox(box);
  })) : null;

  function syncScrollBox(box) {
    const overflows = box.scrollWidth > box.clientWidth + 1 || box.scrollHeight > box.clientHeight + 1;
    if (overflows && !box.hasAttribute('tabindex')) {
      box.tabIndex = 0;
      box.dataset.b3Scroll = '';
      const caption = box.matches('.table-scroll') && box.querySelector('caption');
      if (caption && !box.hasAttribute('role') && !box.hasAttribute('aria-label')) {
        box.setAttribute('role', 'region');
        box.setAttribute('aria-label', caption.textContent.trim());
      }
    } else if (!overflows && 'b3Scroll' in box.dataset) {
      box.removeAttribute('tabindex');
      delete box.dataset.b3Scroll;
    }
  }

  function initScroll(root) {
    root.querySelectorAll('.table-scroll, pre.code-block').forEach((box) => {
      if (!once(box)) return;
      syncScrollBox(box);
      scrollWatch?.observe(box);
      if (box.firstElementChild) scrollWatch?.observe(box.firstElementChild);   // rows that arrive later
    });
  }

  /* --- Form validation --------------------------------------------
     <form data-validate> — native constraints (required, type, min, max,
     minlength, pattern), German messages that say what to do, shown in a
     .form-error below the field (created if missing), aria-invalid +
     aria-describedby, focus on the first problem. data-error="…" on a
     field replaces the built-in message. Your submit handler only runs
     when the form is valid. An optional .form-summary lists all problems. */
  const ERROR_ICON = svg(ICONS.error);

  function fieldMessage(field) {
    const v = field.validity;
    if (v.valid) return '';
    if (field.dataset.error) return field.dataset.error;
    // Letters in a number field: the browser reports them as empty as well
    if (v.badInput) return field.type === 'number' ? 'Gib eine Zahl ein.' : 'Prüfe die Eingabe.';
    if (v.valueMissing) {
      if (field.type === 'checkbox') return 'Setze den Haken, um fortzufahren.';
      if (field.type === 'radio' || field.tagName === 'SELECT') return 'Wähle eine Option aus.';
      if (field.type === 'file') return 'Wähle eine Datei aus.';
      return 'Fülle dieses Feld aus.';
    }
    if (v.typeMismatch && field.type === 'email') return 'Gib eine E-Mail-Adresse mit @ ein, z.' + NBSP + 'B. name@b3-fuerth.de.';
    if (v.typeMismatch && field.type === 'url') return 'Gib eine vollständige Adresse ein, z.' + NBSP + 'B. https://www.b3-fuerth.de.';
    if (v.tooShort) return 'Gib mindestens ' + field.minLength + ' Zeichen ein.';
    if (v.tooLong) return 'Kürze die Eingabe auf höchstens ' + field.maxLength + ' Zeichen.';
    if (v.rangeUnderflow) return 'Gib einen Wert ab ' + rangeLimit(field, field.min) + ' ein.';
    if (v.rangeOverflow) return 'Gib einen Wert bis ' + rangeLimit(field, field.max) + ' ein.';
    if (v.stepMismatch && field.type === 'number') {
      const step = Number(field.step) || 1;
      return step === 1 ? 'Gib eine ganze Zahl ein.' : 'Gib eine Zahl in Schritten von ' + fmt.number(step, (String(step).split('.')[1] || '').length) + ' ein.';
    }
    if (v.patternMismatch) return field.title || 'Halte das vorgegebene Format ein.';
    return 'Prüfe die Eingabe.';
  }

  const rangeLimit = (field, value) =>
    field.type === 'date' ? fmt.date(value) : field.type === 'number' || field.type === 'range' ? fmt.number(value) : value;

  function setFieldError(field, message) {
    const id = (field.id || (field.id = 'b3-field-' + (++uid))) + '-error';
    let error = document.getElementById(id);
    if (!error && !message) { field.removeAttribute('aria-invalid'); return; }
    if (!error) {
      error = document.createElement('span');
      error.className = 'form-error';
      error.id = id;
      (field.closest('.input-unit, .search-container, .check, .switch, .radio-group, .checkbox-group, .upload-zone') || field).after(error);
    }
    const described = (field.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean);
    if (!described.includes(id)) field.setAttribute('aria-describedby', [...described, id].join(' '));
    if (message) field.setAttribute('aria-invalid', 'true'); else field.removeAttribute('aria-invalid');
    error.hidden = !message;
    error.innerHTML = message ? ERROR_ICON : '';
    if (message) error.append(message);
  }

  // One entry per field; a radio group counts once (its first button)
  function validatable(form) {
    const seen = new Set();
    return [...form.elements].filter((el) => {
      if (!el.willValidate) return false;
      if (el.type !== 'radio') return true;
      if (seen.has(el.name)) return false;
      seen.add(el.name);
      return true;
    });
  }

  function validate(form) {
    const invalid = [];
    validatable(form).forEach((field) => {
      const message = fieldMessage(field);
      setFieldError(field, message);
      if (message) invalid.push({ field, message });
    });
    const summary = form.querySelector('.form-summary');
    if (summary) {
      summary.hidden = invalid.length === 0;
      summary.innerHTML = '';
      if (invalid.length) {
        summary.innerHTML = ERROR_ICON + '<div><span class="alert-title"></span><ul></ul></div>';
        summary.querySelector('.alert-title').textContent =
          invalid.length === 1 ? 'Ein Feld braucht noch deine Eingabe.' : invalid.length + ' Felder brauchen noch deine Eingabe.';
        invalid.forEach(({ field, message }) => {
          const li = document.createElement('li');
          const a = document.createElement('a');
          a.href = '#' + field.id;
          // A checkbox label is a whole sentence: there the message stands alone
          const label = field.type === 'checkbox' || field.type === 'radio' ? '' : field.labels?.[0]?.textContent.trim();
          a.textContent = (label ? label + ': ' : '') + message;
          a.addEventListener('click', (e) => { e.preventDefault(); field.focus(); });
          li.appendChild(a);
          summary.querySelector('ul').appendChild(li);
        });
      }
    }
    if (invalid.length) {
      invalid[0].field.focus();
      form.dispatchEvent(new CustomEvent('b3:invalid', { detail: { fields: invalid.map((i) => i.field) }, bubbles: true }));
    }
    return invalid.length === 0;
  }

  function initValidation(root) {
    root.querySelectorAll('form[data-validate]').forEach((form) => {
      if (!once(form)) return;
      form.noValidate = true;   // our messages instead of the browser's bubbles
      // Capturing, so it runs before every handler of the page, also before
      // those that were added earlier than b3.js was loaded
      form.addEventListener('submit', (e) => {
        if (e.target !== form || e.submitter?.formNoValidate) return;   // <button formnovalidate>: save a draft
        if (validate(form)) return;
        e.preventDefault();
        e.stopImmediatePropagation();
      }, true);
      // Once a field is marked, it clears as soon as it is fixed
      const recheck = (e) => {
        const field = e.target;
        if (!field.willValidate) return;
        const marked = field.type === 'radio' ? form.querySelector('input[type="radio"][name="' + CSS.escape(field.name) + '"][aria-invalid="true"]') : field.getAttribute('aria-invalid') === 'true' && field;
        if (marked && field.validity.valid) setFieldError(marked, '');
      };
      form.addEventListener('input', recheck);
      form.addEventListener('change', recheck);
      form.addEventListener('reset', () => {
        validatable(form).forEach((field) => setFieldError(field, ''));
        const summary = form.querySelector('.form-summary');
        if (summary) summary.hidden = true;
      });
    });
  }

  /* Workbench (§ 5.8): the dock's separator resizes it (drag, ↑/↓,
     Shift for big steps, Pos1/Ende), [data-b3-dock-toggle] folds it to
     its header; a .floating-panel[data-b3-drag] moves by its header. */
  function initWorkbench(root) {
    root.querySelectorAll('.dock-resize').forEach((handle) => {
      const dock = handle.closest('.dock');
      if (!dock || !once(handle)) return;
      if (!handle.hasAttribute('aria-label')) handle.setAttribute('aria-label', strings.resize);
      handle.setAttribute('aria-valuemin', '0');
      handle.setAttribute('aria-valuemax', '100');
      const limits = () => ({ min: 96, max: Math.max(96, Math.round((dock.parentElement?.clientHeight || innerHeight) * 0.75)) });
      // A focusable separator must always say where it is (ARIA)
      const say = (height) => {
        const { min, max } = limits();
        const share = Math.round(100 * (height - min) / Math.max(1, max - min));
        handle.setAttribute('aria-valuenow', String(Math.min(100, Math.max(0, share))));
      };
      say(dock.getBoundingClientRect().height);
      const set = (h) => {
        const { min, max } = limits();
        const height = Math.round(Math.min(max, Math.max(min, h)));
        // A custom property, not an inline height: .dock.collapsed must still win
        dock.style.setProperty('--dock-height', height + 'px');
        say(height);
        dock.dispatchEvent(new CustomEvent('b3:resize', { detail: { height }, bubbles: true }));
      };
      handle.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        handle.setPointerCapture(e.pointerId);
        const startY = e.clientY;
        const startHeight = dock.getBoundingClientRect().height;
        const move = (ev) => set(startHeight + startY - ev.clientY);
        const up = () => {
          handle.removeEventListener('pointermove', move);
          handle.removeEventListener('pointerup', up);
          handle.removeEventListener('pointercancel', up);
        };
        handle.addEventListener('pointermove', move);
        handle.addEventListener('pointerup', up);
        handle.addEventListener('pointercancel', up);
      });
      handle.addEventListener('keydown', (e) => {
        const height = dock.getBoundingClientRect().height;
        const step = e.shiftKey ? 96 : 24;
        const target = { ArrowUp: height + step, ArrowDown: height - step, Home: limits().min, End: limits().max }[e.key];
        if (target === undefined) return;
        e.preventDefault();
        set(target);
      });
    });
    root.querySelectorAll('[data-b3-dock-toggle]').forEach((btn) => {
      const dock = btn.closest('.dock');
      if (!dock || !once(btn)) return;
      btn.setAttribute('aria-expanded', String(!dock.classList.contains('collapsed')));
      btn.addEventListener('click', () => {
        const collapsed = dock.classList.toggle('collapsed');
        btn.setAttribute('aria-expanded', String(!collapsed));
        dock.dispatchEvent(new CustomEvent('b3:toggle', { detail: { collapsed }, bubbles: true }));
      });
    });
    root.querySelectorAll('.floating-panel[data-b3-drag]').forEach((panel) => {
      const header = panel.querySelector('.floating-panel-header');
      if (!header || !once(panel)) return;
      header.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || e.target.closest('button, a, input, select, textarea')) return;
        e.preventDefault();
        header.setPointerCapture(e.pointerId);
        const parent = panel.offsetParent || document.body;
        const start = { x: e.clientX, y: e.clientY, left: panel.offsetLeft, top: panel.offsetTop };
        const clamp = (v, max) => Math.min(Math.max(0, v), Math.max(0, max));
        const move = (ev) => {
          panel.style.left = clamp(start.left + ev.clientX - start.x, parent.clientWidth - panel.offsetWidth) + 'px';
          panel.style.top = clamp(start.top + ev.clientY - start.y, parent.clientHeight - panel.offsetHeight) + 'px';
          panel.style.right = 'auto';
          panel.style.bottom = 'auto';
        };
        const up = () => {
          header.removeEventListener('pointermove', move);
          header.removeEventListener('pointerup', up);
          header.removeEventListener('pointercancel', up);
        };
        header.addEventListener('pointermove', move);
        header.addEventListener('pointerup', up);
        header.addEventListener('pointercancel', up);
      });
    });
  }

  function init(root = document) {
    initWorkbench(root);
    initTabs(root);
    initToggles(root);
    initMenus(root);
    initCopy(root);
    initValidation(root);   // before other submit handlers: they only see valid forms
    initForms(root);
    initExercises(root);
    initAnswers(root);
    initCardBoxes(root);
    initSort(root);
    initScroll(root);
    initQuiz(root);
  }

  // Apply the theme before first paint where possible (the <head> snippet does it earlier)
  if (!document.documentElement.hasAttribute('data-theme')) {
    document.documentElement.setAttribute('data-theme', resolveTheme(getTheme()));
  }

  window.B3 = { init, toast, confirm: confirmDialog, menu: menuFromCode, strings, setTheme, getTheme, validate, setFieldError, parseNumber, fmt, setCardBox, celebrate };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => init());
  else init();
})();
