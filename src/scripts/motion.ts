/**
 * Page motion: anchor glides, reveals, nav state, parallax, menu.
 * Wheel input is eased into one continuous glide; touch, keyboard and scrollbar stay native.
 * Everything else reacts to scroll in a single rAF-throttled pass and never forces layout.
 */

const reducedQuery = matchMedia('(prefers-reduced-motion: reduce)');

export function initMotion() {
  const root = document.documentElement;
  const reduced = () => reducedQuery.matches;

  /* ---------- anchor glide ---------- */
  let glide = 0;
  const stopGlide = () => { if (glide) { cancelAnimationFrame(glide); glide = 0; } };
  // the visitor always wins: any manual input cancels a glide in progress
  for (const type of ['wheel', 'touchstart', 'keydown', 'pointerdown'])
    addEventListener(type, stopGlide, { passive: true });

  /* ---------- wheel smoothing ----------
     One notch of a mouse wheel becomes a single eased glide instead of a hard step.
     Each wheel event only moves a target; the page then eases toward it, so several
     notches in a row blend into one continuous movement. */
  let wTarget = 0, wCur = 0, wRaf = 0, wLast = 0;
  const stopWheel = () => { if (wRaf) { cancelAnimationFrame(wRaf); wRaf = 0; } };
  const wheelStep = (now: number) => {
    const dt = Math.min(64, now - wLast); wLast = now;
    wTarget = Math.max(0, Math.min(root.scrollHeight - innerHeight, wTarget));
    wCur += (wTarget - wCur) * (1 - Math.exp(-dt / 130)); // time-based, so the feel is identical at any refresh rate
    if (Math.abs(wTarget - wCur) < 0.5) { scrollTo(0, wTarget); wRaf = 0; return; }
    scrollTo(0, wCur);
    wRaf = requestAnimationFrame(wheelStep);
  };
  if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
    addEventListener('wheel', (e) => {
      // leave pinch-zoom, sideways scrolling, the open menu and reduced-motion visitors alone
      if (e.ctrlKey || reduced() || Math.abs(e.deltaX) > Math.abs(e.deltaY) || root.classList.contains('menu-open')) return;
      e.preventDefault();
      stopGlide();
      if (!wRaf) { wCur = wTarget = scrollY; wLast = performance.now(); }
      wTarget += e.deltaMode === 1 ? e.deltaY * 40 : e.deltaMode === 2 ? e.deltaY * innerHeight : e.deltaY;
      if (!wRaf) wRaf = requestAnimationFrame(wheelStep);
    }, { passive: false });
    // keyboard, scrollbar drags and touch take over immediately
    for (const type of ['keydown', 'pointerdown', 'touchstart']) addEventListener(type, stopWheel, { passive: true });
  }

  const glideTo = (el: HTMLElement | null) => {
    stopGlide(); stopWheel();
    const target = () => {
      const max = root.scrollHeight - innerHeight;
      return Math.max(0, Math.min(max, el ? el.getBoundingClientRect().top + scrollY : 0));
    };
    const from = scrollY, dist = target() - from;
    if (reduced() || Math.abs(dist) < 2) { scrollTo(0, target()); return; }
    const duration = Math.min(1200, 520 + Math.abs(dist) * 0.11);
    const start = performance.now();
    const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      scrollTo(0, from + (target() - from) * ease(t));
      glide = t < 1 ? requestAnimationFrame(step) : 0;
    };
    glide = requestAnimationFrame(step);
  };

  document.addEventListener('click', (e) => {
    const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[href^="#"]');
    if (!a) return;
    const id = a.getAttribute('href')!;
    if (id.length < 2) return;
    const el = id === '#top' ? null : document.querySelector<HTMLElement>(id);
    if (id !== '#top' && !el) return;
    e.preventDefault();
    closeMenu();
    glideTo(el);
    if (el) { el.setAttribute('tabindex', '-1'); el.focus({ preventScroll: true }); }
    history.replaceState(null, '', el ? id : location.pathname);
  });

  /* ---------- split text into masked words ---------- */
  document.querySelectorAll<HTMLElement>('[data-split]').forEach((el) => {
    let i = 0;
    const walk = (node: Node) => {
      for (const child of [...node.childNodes]) {
        if (child.nodeType === 3) {
          const frag = document.createDocumentFragment();
          for (const part of child.textContent!.split(/(\s+)/)) {
            if (!part) continue;
            if (/^\s+$/.test(part)) { frag.append(' '); continue; }
            const w = document.createElement('span'); w.className = 'w';
            const inner = document.createElement('span'); inner.textContent = part;
            inner.style.setProperty('--i', String(i++));
            w.append(inner); frag.append(w);
          }
          child.replaceWith(frag);
        } else if (child.nodeType === 1) walk(child);
      }
    };
    el.setAttribute('aria-label', el.textContent!.trim().replace(/\s+/g, ' '));
    walk(el);
    el.querySelectorAll('.w').forEach((w) => w.setAttribute('aria-hidden', 'true'));
  });

  /* ---------- reveal on scroll ---------- */
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
  }, { rootMargin: '0px 0px -12% 0px', threshold: 0.08 });
  document.querySelectorAll('[data-reveal], [data-split]').forEach((el) => {
    // the first screen always plays its entrance, whatever the viewport height
    if (el.closest('.hero')) requestAnimationFrame(() => el.classList.add('in'));
    else io.observe(el);
  });

  /* ---------- scroll state: nav theme, current link, progress, parallax ---------- */
  const sections = [...document.querySelectorAll<HTMLElement>('[data-theme]')].map((el) => ({ el, top: 0, bottom: 0 }));
  const drifters = [...document.querySelectorAll<HTMLElement>('[data-speed]')].map((el) => ({ el, mid: 0, speed: parseFloat(el.dataset.speed!) }));
  const links = [...document.querySelectorAll<HTMLAnchorElement>('.nav__links a')];
  const bar = document.querySelector<HTMLElement>('.progress');
  let maxScroll = 1, lastY = scrollY, current = '', hidden = false, queued = false;

  // geometry is read once per resize, so scrolling never triggers layout
  const measure = () => {
    const y = scrollY;
    for (const s of sections) { const r = s.el.getBoundingClientRect(); s.top = r.top + y; s.bottom = r.bottom + y; }
    for (const d of drifters) { const r = d.el.parentElement!.getBoundingClientRect(); d.mid = r.top + y + r.height / 2; }
    maxScroll = Math.max(1, root.scrollHeight - innerHeight);
  };

  const update = () => {
    queued = false;
    const y = scrollY, vh = innerHeight;
    let theme = 'blue', now = '';
    for (const s of sections) {
      if (s.top <= y + 36 && s.bottom > y + 36) theme = s.el.dataset.theme!;
      if (s.el.id && s.top <= y + vh * 0.45 && s.bottom > y + vh * 0.45) now = s.el.id;
    }
    if (root.dataset.nav !== theme) root.dataset.nav = theme;
    if (now !== current) {
      current = now;
      for (const a of links) a.classList.toggle('is-current', a.getAttribute('href') === '#' + now);
    }
    const hide = y > lastY && y > vh * 0.6 && !root.classList.contains('menu-open');
    if (hide !== hidden && y !== lastY) { hidden = hide; root.classList.toggle('nav-hidden', hide); }
    lastY = y;
    if (bar) bar.style.transform = `scaleX(${(y / maxScroll).toFixed(4)})`;
    if (!reduced()) {
      for (const d of drifters) {
        const off = d.mid - y - vh / 2;
        if (Math.abs(off) > vh * 1.5) continue;
        d.el.style.transform = `translate3d(0, ${(off * d.speed).toFixed(1)}px, 0)`;
      }
    }
  };
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };
  addEventListener('scroll', queue, { passive: true });
  new ResizeObserver(() => { measure(); queue(); }).observe(document.body);
  measure(); update();

  /* ---------- mobile menu ---------- */
  const toggle = document.querySelector<HTMLButtonElement>('.nav__toggle');
  const menu = document.querySelector<HTMLElement>('.menu');
  function closeMenu() {
    if (!root.classList.contains('menu-open')) return;
    root.classList.remove('menu-open');
    toggle?.setAttribute('aria-expanded', 'false');
    menu?.setAttribute('inert', '');
  }
  toggle?.addEventListener('click', () => {
    if (root.classList.contains('menu-open')) return closeMenu();
    stopGlide();
    root.classList.add('menu-open');
    toggle.setAttribute('aria-expanded', 'true');
    menu?.removeAttribute('inert');
  });
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && root.classList.contains('menu-open')) { closeMenu(); toggle?.focus(); }
  });
  matchMedia('(min-width: 800px)').addEventListener('change', closeMenu);

  /* ---------- live clock ---------- */
  document.querySelectorAll<HTMLElement>('[data-clock]').forEach((el) => {
    const tz = el.dataset.clock || 'UTC';
    const fmt = () => {
      try {
        el.textContent = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: tz, timeZoneName: 'short' }).format(new Date());
      } catch { el.textContent = new Date().toISOString().slice(11, 16) + ' UTC'; }
    };
    fmt(); setInterval(fmt, 30000);
  });

  /* ---------- copy email ---------- */
  document.querySelectorAll<HTMLButtonElement>('[data-copy]').forEach((btn) => {
    const label = btn.querySelector<HTMLElement>('[data-copy-label]')!;
    const original = label.textContent!;
    btn.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(btn.dataset.copy!); label.textContent = 'Copied to clipboard'; }
      catch { label.textContent = btn.dataset.copy!; }
      setTimeout(() => (label.textContent = original), 2200);
    });
  });

  /* ---------- expertise accordion: one open at a time ---------- */
  const rows = [...document.querySelectorAll<HTMLDetailsElement>('.skill')];
  rows.forEach((row) => row.addEventListener('toggle', () => {
    if (row.open) rows.forEach((r) => r !== row && (r.open = false));
  }));
}
