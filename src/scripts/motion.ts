import Lenis from 'lenis';

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;

export function initMotion() {
  const root = document.documentElement;

  /* ---------- smooth scroll ---------- */
  let lenis: Lenis | null = null;
  if (!reduced) {
    lenis = new Lenis({ lerp: 0.11, wheelMultiplier: 1 });
    const raf = (t: number) => { lenis!.raf(t); requestAnimationFrame(raf); };
    requestAnimationFrame(raf);
  }
  const scrollTo = (target: string) => {
    const el = target === '#top' ? document.body : document.querySelector<HTMLElement>(target);
    if (!el) return;
    if (lenis) lenis.scrollTo(target === '#top' ? 0 : el, { duration: 1.4 });
    else el.scrollIntoView();
    if (target !== '#top') { el.setAttribute('tabindex', '-1'); el.focus({ preventScroll: true }); }
  };
  document.addEventListener('click', (e) => {
    const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[href^="#"]');
    if (!a) return;
    const id = a.getAttribute('href')!;
    if (id.length < 2) return;
    e.preventDefault();
    closeMenu();
    scrollTo(id);
    history.replaceState(null, '', id === '#top' ? location.pathname : id);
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
  requestAnimationFrame(() => root.classList.add('is-ready'));

  /* ---------- nav theme follows the section under it ---------- */
  const themed = [...document.querySelectorAll<HTMLElement>('[data-theme]')];
  const links = [...document.querySelectorAll<HTMLAnchorElement>('.nav__links a')];
  let lastY = 0;
  const onScroll = () => {
    const y = scrollY;
    let theme = 'blue', current = '';
    for (const s of themed) {
      const r = s.getBoundingClientRect();
      if (r.top <= 36 && r.bottom > 36) theme = s.dataset.theme!;
      if (r.top <= innerHeight * 0.45 && r.bottom > innerHeight * 0.45 && s.id) current = s.id;
    }
    root.dataset.nav = theme;
    links.forEach((a) => a.classList.toggle('is-current', a.getAttribute('href') === '#' + current));
    root.classList.toggle('nav-hidden', y > lastY && y > innerHeight * 0.6 && !root.classList.contains('menu-open'));
    root.style.setProperty('--progress', String(y / Math.max(1, document.documentElement.scrollHeight - innerHeight)));
    lastY = y;
  };
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  /* ---------- parallax ---------- */
  const par = [...document.querySelectorAll<HTMLElement>('[data-speed]')];
  if (!reduced && par.length) {
    const tick = () => {
      const vh = innerHeight;
      for (const el of par) {
        const host = el.parentElement!.getBoundingClientRect();
        if (host.bottom < -200 || host.top > vh + 200) continue;
        const off = (host.top + host.height / 2 - vh / 2) * parseFloat(el.dataset.speed!);
        el.style.transform = `translate3d(0, ${off.toFixed(1)}px, 0)`;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  /* ---------- mobile menu ---------- */
  const toggle = document.querySelector<HTMLButtonElement>('.nav__toggle');
  const menu = document.querySelector<HTMLElement>('.menu');
  function closeMenu() {
    if (!root.classList.contains('menu-open')) return;
    root.classList.remove('menu-open');
    toggle?.setAttribute('aria-expanded', 'false');
    menu?.setAttribute('inert', '');
    lenis?.start();
  }
  toggle?.addEventListener('click', () => {
    const open = !root.classList.contains('menu-open');
    if (!open) return closeMenu();
    root.classList.add('menu-open');
    toggle.setAttribute('aria-expanded', 'true');
    menu?.removeAttribute('inert');
    lenis?.stop();
  });
  addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeMenu(); toggle?.focus(); } });
  matchMedia('(min-width: 800px)').addEventListener('change', closeMenu);

  /* ---------- hero readout ---------- */
  const readout = document.querySelector<HTMLElement>('[data-readout]');
  if (readout && fine) {
    addEventListener('pointermove', (e) => {
      readout.textContent = `X ${String(Math.round(e.clientX)).padStart(4, '0')}  Y ${String(Math.round(e.clientY)).padStart(4, '0')}`;
    });
  }

  /* ---------- live clock ---------- */
  document.querySelectorAll<HTMLElement>('[data-clock]').forEach((el) => {
    const tz = el.dataset.clock || 'UTC';
    const fmt = () => {
      try {
        el.textContent = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: tz, timeZoneName: 'short' }).format(new Date());
      } catch { el.textContent = new Date().toISOString().slice(11, 16) + ' UTC'; }
    };
    fmt(); setInterval(fmt, 20000);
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
