// Shared offline player. No network, external fonts or presentation library.
(() => {
  const stage = document.querySelector('.stage');
  const pages = [...stage.querySelectorAll(':scope > section.slide')];
  if (!pages.length) throw Error('缺少 section.slide');
  const pad = n => String(n).padStart(2, '0');
  const menu = document.createElement('dialog');
  menu.setAttribute('aria-label','选页');
  menu.dataset.screenOnly = '';
  menu.className = 'deck-menu';
  menu.innerHTML = '<header>跳到指定页面<button type="button" aria-label="关闭">关闭</button></header>';
  document.body.append(menu);
  const closeMenu = () => { if (menu.open) menu.close(); };
  menu.querySelector('button').onclick = closeMenu;
  menu.addEventListener('click', e => { if (e.target === menu) closeMenu(); });
  const buttons = pages.map((p,i) => {
    const name = p.getAttribute('aria-label') || p.querySelector('h1,h2')?.innerText || '第 '+(i+1)+' 页';
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = pad(i+1)+'　'+name;
    b.onclick = () => go(i);
    menu.append(b);
    p.querySelectorAll('[data-number]').forEach(el => el.textContent = pad(i+1)+' / '+pad(pages.length));
    return b;
  });
  const nav = document.createElement('nav');
  nav.dataset.screenOnly = '';
  nav.className = 'deck-controls';
  nav.setAttribute('aria-label','放映控制');
  nav.innerHTML = '<button title="上一页（←）">上一页</button><button title="选页（O）">选页</button><button title="下一页（→）">下一页</button><button title="切换全屏（F）">全屏</button>';
  document.body.append(nav);
  const [prev, list, next, full] = nav.children;
  let at = -1, start = null, timer;
  // Only explicitly marked artwork can animate. The original img stays in the layout.
  const still = matchMedia('print, (prefers-reduced-motion: reduce)');
  const artwork = pages.flatMap(page => [...page.querySelectorAll('[data-motion-src]')]
    .map(box => ({page, box, img:box.querySelector(':scope > img')}))
    .filter(item => item.img && item.box.dataset.motionSrc));
  function syncMotion() {
    for (const item of artwork) {
      const {page, box, img} = item;
      if (page !== pages[at] || document.hidden || still.matches || page.dataset.judgeMode === 'true') {
        if (item.video) { item.video.hidden=true; item.video.pause(); }
        continue;
      }
      if (!item.video) {
        const video = item.video = document.createElement('video');
        video.dataset.screenOnly = '';
        video.setAttribute('aria-hidden','true');
        video.muted = video.loop = video.playsInline = video.hidden = true;
        video.poster = img.currentSrc || img.src;
        video.onplaying = () => { if (!video.paused) video.hidden=false; };
        video.onerror = video.onwaiting = video.onpause = () => { video.hidden=true; };
        video.src = box.dataset.motionSrc;
        img.before(video);
      }
      const {video} = item;
      if (video.paused && !video.error) video.play().catch(() => {
        if (video.paused) video.hidden=true;
      });
    }
  }
  if (artwork.length) {
    still.addEventListener('change', syncMotion);
    document.addEventListener('visibilitychange', syncMotion);
    const modes = new MutationObserver(syncMotion);
    for (const page of new Set(artwork.map(item => item.page)))
      modes.observe(page,{attributes:true,attributeFilter:['data-judge-mode']});
  }
  const reveal = () => {
    nav.classList.add('awake');
    clearTimeout(timer);
    timer = setTimeout(() => nav.classList.remove('awake'), 1800);
  };
  function go(n) {
    closeMenu();
    if (!Number.isInteger(n) || n<0 || n>=pages.length) return;
    if (at >= 0 && at !== n) pages[at].querySelectorAll('video,audio').forEach(v=>v.pause());
    at=n;
    pages.forEach((p,i) => {
      p.hidden = i!==at;
      buttons[i].setAttribute('aria-current', i===at ? 'page' : 'false');
    });
    syncMotion();
    prev.disabled = at===0;
    next.disabled = at===pages.length-1;
    nav.classList.remove('awake');
    if (nav.contains(document.activeElement)) document.activeElement.blur();
    if (location.hash !== '#'+(n+1)) {
      try { history.replaceState(null,'','#'+(n+1)); } catch {}
    }
  }
  function overview() {
    if (menu.open) return closeMenu();
    menu.showModal();
    buttons[at].focus();
  }
  async function fullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { full.textContent='请用浏览器全屏'; reveal(); }
  }
  function play() {
    const video = pages[at].querySelector('video:not([data-motion-src] > video)');
    if (!video) return;
    if (video.paused) video.play().catch(()=>{video.controls=true;});
    else video.pause();
  }
  prev.onclick=()=>go(at-1); next.onclick=()=>go(at+1);
  full.onclick=fullscreen; list.onclick=overview;
  const interactive='input,textarea,select,button,a,video,audio,[contenteditable="true"],[data-control]';
  document.addEventListener('keydown',e=>{
    if(e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    const k=e.key.toLowerCase();
    if(menu.open){ if(k==='o') closeMenu(); return; }
    if(e.target.closest('input,textarea,select,[contenteditable="true"]')) return;
    if(e.target.closest(interactive) && [' ','enter'].includes(k)) return;
    if(['arrowright','pagedown',' '].includes(k)) go(at+1);
    else if(['arrowleft','pageup'].includes(k)) go(at-1);
    else if(k==='home') go(0);
    else if(k==='end'||k==='0') go(pages.length-1);
    else if(/^[1-9]$/.test(k)) go(+k-1);
    else if(k==='o') overview();
    else if(k==='f') fullscreen();
    else if(k==='p') play();
    else return;
    e.preventDefault();
  });
  document.addEventListener('pointermove',e=>{ if(e.clientY>innerHeight-65) reveal(); });
  stage.addEventListener('pointerdown',e=>{
    if(!e.isPrimary || e.button!==0 || e.target.closest(interactive)) return;
    start=[e.clientX,e.clientY,e.pointerId];
  });
  stage.addEventListener('pointercancel',()=>start=null);
  stage.addEventListener('pointerup',e=>{
    const pos=start; start=null;
    if(!pos || pos[2]!==e.pointerId || e.target.closest(interactive)) return;
    const dx=e.clientX-pos[0], dy=e.clientY-pos[1];
    if(Math.abs(dx)>40 && Math.abs(dx)>Math.abs(dy)) return go(at+(dx<0?1:-1));
    if(Math.hypot(dx,dy)>12) return;
    const rect=stage.getBoundingClientRect();
    const x=(e.clientX-rect.x)/rect.width;
    if(e.pointerType==='touch' && x>.36 && x<.64) return reveal();
    go(at+(x<.36?-1:1));
  });
  const fromHash=()=>go(Math.min(pages.length-1,Math.max(0,parseInt(location.hash.slice(1),10)-1 || 0)));
  window.addEventListener('hashchange',fromHash);
  fromHash();
  window.campusDeck = {go, get current(){ return at; }, count:pages.length};
})();
