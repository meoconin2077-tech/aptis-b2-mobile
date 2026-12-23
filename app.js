(function () {
  'use strict';

  const DATA = window.APTIS_DATA;
  const STORE_KEY = 'aptis_mobile_v1';
  const EXAM_TS = new Date('2026-12-23T13:30:00+07:00').getTime();
  const ORDER = ['p5', 'r23', 'r4', 'l3', 'l2', 'l4', 'p1'];
  const PROG_SECTIONS = ['p5', 'r23', 'r4', 'l3', 'l2', 'l4'];

  const SECTIONS = {
    p5:  { name: 'Reading P5',    sub: 'Ghép heading',        icon: 'P5', color: 'reading',   kind: 'reading',   desc: 'Đúng 13 topic cô giao (6 mới + 7 cũ). Web chỉ có 7 heading — đề thi thật có thêm 1 heading nhiễu, gặp heading lạ thì loại.' },
    r23: { name: 'Reading P2+3',  sub: 'Sắp xếp câu',         icon: 'P2', color: 'reading',   kind: 'reading',   desc: 'Đúng 12 topic cô giao. Mỗi câu: câu 0 cố định + xếp 5 câu còn lại theo thứ tự.' },
    r4:  { name: 'Reading P4',    sub: 'Ghép ý kiến',         icon: 'P4', color: 'reading',   kind: 'reading',   desc: 'Đúng 6 nhóm cô giao = 8 biến thể. Quy tắc: 7 câu = 3 cặp + 1 câu lẻ.' },
    l3:  { name: 'Listening P3',  sub: 'Ý kiến M/W/B',        icon: 'P3', color: 'listening', kind: 'listening', desc: 'Đủ 17 topic + Mẹo cô giáo Q15 nguyên văn Word (thơ/cách đọc dễ nhớ của cô). Audio phát trực tiếp từ web.' },
    l2:  { name: 'Listening P2',  sub: 'Ghép người nói',      icon: 'P2', color: 'listening', kind: 'listening', desc: 'Đúng 8 topic cô giao. Nghe 4 người nói và chọn 1 trong 6 ý kiến.' },
    l4:  { name: 'Listening P4',  sub: 'Đoạn dài Q16–17',     icon: 'P4', color: 'listening', kind: 'listening', desc: 'Đủ 71 topic web. Ưu tiên quét 25 topic đầu; phần còn lại mở khi còn giờ.' },
    p1:  { name: 'Listening P1',  sub: 'Mẹo cô cho',          icon: 'P1', color: 'warn',      kind: 'listening', desc: 'P1 không chia chủ đề (399 câu trên web). Đây là 11 câu khớp mẹo cô: “theatre”, giờ hẹn 5:30 / 6:30 / 7:30.' }
  };

  let state = loadState();
  let deferredPrompt = null;
  let countdownTimer = null;
  let flash = { deck: null, idx: 0, revealed: false, remembered: 0 };
  let l4Filter = { q: '', mode: 'priority' };
  let resetArmed = false;
  let resetTimer = null;

  /* ---------------- storage & helpers ---------------- */
  function loadState() {
    try {
      const s = JSON.parse(localStorage.getItem(STORE_KEY) || '{}') || {};
      return { done: s.done || {}, last: s.last || null, theme: s.theme === 'light' ? 'light' : 'dark' };
    } catch (e) {
      return { done: {}, last: null, theme: 'dark' };
    }
  }
  function saveState() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) {}
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function nl2br(s) { return esc(s).replace(/\n/g, '<br>'); }
  function norm(s) {
    return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
  }
  function seededShuffle(arr, seedStr) {
    let seed = 2166136261;
    for (let i = 0; i < seedStr.length; i++) { seed ^= seedStr.charCodeAt(i); seed = Math.imul(seed, 16777619); }
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const j = seed % (i + 1);
      const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function randShuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function buzz(ms) { try { if (navigator.vibrate) navigator.vibrate(ms || 8); } catch (e) {} }
  let toastTimer = null;
  function toast(msg) {
    const t = document.getElementById('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 1900);
  }
  function applyTheme() {
    document.documentElement.dataset.theme = state.theme || 'dark';
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', state.theme === 'light' ? '#f4f7fc' : '#05080f');
  }
  function isStandalone() {
    return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
  }
  function fmtTime(sec) {
    if (!isFinite(sec) || sec < 0) return '0:00';
    const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
    return m + ':' + String(s).padStart(2, '0');
  }

  /* ---------------- progress ---------------- */
  function dkey(sec, slug) { return sec + ':' + slug; }
  function isDone(sec, slug) { return !!state.done[dkey(sec, slug)]; }
  function setDone(sec, slug, val) {
    if (val) state.done[dkey(sec, slug)] = 1; else delete state.done[dkey(sec, slug)];
    saveState();
  }
  function sectionStats(sec) {
    let d = 0;
    for (const it of DATA[sec].items) if (isDone(sec, it.slug)) d++;
    return { done: d, total: DATA[sec].items.length };
  }
  function totalStats() {
    let d = 0, t = 0;
    for (const s of PROG_SECTIONS) { const st = sectionStats(s); d += st.done; t += st.total; }
    return { done: d, total: t };
  }
  function setLast(sec, item) {
    if (!item || !item.slug) return;
    state.last = { sec: sec, slug: item.slug, title: item.title };
    saveState();
  }
  function isValidLast(last) {
    if (!last || !DATA[last.sec] || last.sec === 'p1') return false;
    return DATA[last.sec].items.some(it => it.slug === last.slug);
  }

  /* ---------------- routing ---------------- */
  function parseRoute() {
    const raw = location.hash.replace(/^#\/?/, '');
    const parts = raw.split('/').filter(Boolean).map(p => { try { return decodeURIComponent(p); } catch (e) { return p; } });
    return { section: parts[0] || 'home', slug: parts[1] || null, sub: parts[2] || null, parts: parts };
  }
  function findItem(sec, slug) {
    if (!DATA[sec]) return null;
    return DATA[sec].items.find(it => it.slug === slug) || null;
  }
  function setNavActive(tab) {
    document.querySelectorAll('.nav-item').forEach(a => {
      a.classList.toggle('active', a.dataset.tab === tab);
      if (a.dataset.tab === tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
  }
  function render() {
    clearInterval(countdownTimer);
    countdownTimer = null;
    const r = parseRoute();
    const app = document.getElementById('app');
    let html = '';
    let isTopic = false;
    let tab = 'home';

    if (r.section === 'home') {
      html = viewHome();
    } else if (r.section === 'cards') {
      html = viewCards(); tab = 'cards';
    } else if (r.section === 'cheat') {
      html = viewCheat(); tab = 'cheat';
    } else if (r.section === 'progress') {
      html = viewProgress(); tab = 'progress';
    } else if (r.section === 'writing') {
      tab = 'writing';
      if (r.slug === 'email') html = viewWritingEmail();
      else if (r.slug === 'solutions') html = viewWritingSolutions();
      else if (r.slug === 'part1') html = viewWritingPart1();
      else if (r.slug === 'part23') html = viewWritingPart23();
      else if (r.slug === 'sets') html = viewWritingSets();
      else if (r.slug === 'set' && r.sub) html = viewWritingSet(r.sub);
      else html = viewWritingHub();
    } else if (r.section === 'speaking') {
      tab = 'speaking';
      if (r.slug === 'frames') html = viewSpeakingFrames();
      else if (r.slug === 'p1') html = viewSpeakingP1();
      else if (r.slug === 'p2' && r.sub) html = viewSpeakingPicDetail('p2', r.sub);
      else if (r.slug === 'p2') html = viewSpeakingPicList('p2');
      else if (r.slug === 'p3' && r.sub) html = viewSpeakingPicDetail('p3', r.sub);
      else if (r.slug === 'p3') html = viewSpeakingPicList('p3');
      else if (r.slug === 'p4' && r.sub) html = viewSpeakingP4Detail(r.sub);
      else if (r.slug === 'p4') html = viewSpeakingP4List();
      else html = viewSpeakingHub();
    } else if (DATA[r.section]) {
      if (r.section === 'p1') {
        html = viewP1();
      } else if (r.section === 'l3' && r.slug === 'meo-co-giao') {
        html = viewL3Teacher();
      } else if (r.slug) {
        const item = findItem(r.section, r.slug);
        if (item) {
          isTopic = true;
          setLast(r.section, item);
          html = viewTopic(r.section, item);
        } else {
          html = viewSection(r.section);
        }
      } else {
        html = viewSection(r.section);
      }
    } else {
      location.hash = '#/';
      return;
    }

    stopAudio();
    document.body.classList.toggle('topic-page', isTopic);
    document.body.classList.toggle('tab-page', !isTopic);
    app.innerHTML = html;
    setNavActive(tab);
    wireInstallButtons();
    if (r.section === 'home') { wireHome(); startCountdown(); }
    else if (r.section === 'cards') wireCards();
    else if (r.section === 'progress') wireProgress();
    else if (r.section === 'cheat') wireCheat();
    else if (r.section === 'writing') { wireWriting(r); wirePlayers(app); }
    else if (r.section === 'speaking') { wireSpeaking(r); wirePlayers(app); }
    else if (r.section === 'p1') { wirePlayers(app); }
    else if (r.section && DATA[r.section]) {
      const item = r.slug ? findItem(r.section, r.slug) : null;
      if (item) wireTopic(r.section, item);
      else wireSection(r.section);
    }
    window.scrollTo(0, 0);
  }

  /* ---------------- shared components ---------------- */
  function topbar(opts) {
    const kickerCls = opts.orange ? 'kicker orange' : 'kicker';
    return '<header class="topbar">'
      + (opts.back ? '<a class="icon-btn" href="' + opts.back + '" aria-label="Quay lại">‹</a>' : '')
      + '<div class="topbar-title">' + (opts.kicker ? '<span class="' + kickerCls + '">' + esc(opts.kicker) + '</span>' : '')
      + '<span class="title-wrap">' + esc(opts.title) + '</span></div>'
      + (opts.right || '') + '</header>';
  }
  function progressBar(sec) {
    const st = sectionStats(sec);
    const pct = st.total ? Math.round(st.done / st.total * 100) : 0;
    return '<div class="progress-row"><div class="track"><i style="width:' + pct + '%"></i></div><span class="num">' + st.done + '/' + st.total + ' · ' + pct + '%</span></div>';
  }
  let sharedAudio = null;
  let activePlayer = null;

  function playerHtml(src, label) {
    return '<div class="player" data-src="' + esc(src) + '">'
      + '<button type="button" class="p-play" aria-label="Phát audio">▶</button>'
      + '<div class="p-mid"><div class="p-top"><span class="p-label">' + esc(label || 'Audio bài nghe') + '</span><span class="p-time">0:00</span></div>'
      + '<input class="p-seek" type="range" min="0" max="100" value="0" step="0.1" aria-label="Tiến độ audio">'
      + '<div class="p-status">Không tải được audio — kiểm tra mạng rồi thử lại.</div></div>'
      + '<button type="button" class="p-speed" aria-label="Tốc độ phát">1×</button>'
      + '<button type="button" class="p-back" aria-label="Lùi 5 giây">↺5</button>'
      + '</div>';
  }
  function setPlayerStatus(p, msg) {
    const status = p && p.querySelector('.p-status');
    if (!status) return;
    if (!msg) { status.classList.remove('show'); status.textContent = ''; return; }
    status.textContent = msg; status.classList.add('show');
  }
  function getSharedAudio() {
    if (sharedAudio) return sharedAudio;
    const audio = new Audio();
    audio.preload = 'metadata';
    audio.setAttribute('playsinline', '');
    audio.style.display = 'none';
    document.body.appendChild(audio);
    audio.addEventListener('play', () => {
      if (!activePlayer) return;
      const b = activePlayer.querySelector('.p-play'); if (b) b.textContent = '⏸';
      setPlayerStatus(activePlayer, '');
    });
    audio.addEventListener('pause', () => {
      if (!activePlayer) return;
      const b = activePlayer.querySelector('.p-play'); if (b) b.textContent = '▶';
    });
    audio.addEventListener('ended', () => {
      if (!activePlayer) return;
      const b = activePlayer.querySelector('.p-play'); if (b) b.textContent = '▶';
      const sk = activePlayer.querySelector('.p-seek'); if (sk) sk.value = '100';
    });
    audio.addEventListener('loadedmetadata', () => {
      if (!activePlayer) return;
      const t = activePlayer.querySelector('.p-time'); if (t) t.textContent = '0:00 / ' + fmtTime(audio.duration);
    });
    audio.addEventListener('timeupdate', () => {
      if (!activePlayer) return;
      const t = activePlayer.querySelector('.p-time'); if (t) t.textContent = fmtTime(audio.currentTime) + ' / ' + fmtTime(audio.duration);
      const sk = activePlayer.querySelector('.p-seek');
      if (sk && !activePlayer._seeking && isFinite(audio.duration) && audio.duration > 0) sk.value = String(audio.currentTime / audio.duration * 100);
    });
    audio.addEventListener('error', () => {
      if (activePlayer) setPlayerStatus(activePlayer, 'Không tải được audio — kiểm tra mạng rồi thử lại.');
    });
    sharedAudio = audio;
    return audio;
  }
  function stopAudio() {
    if (activePlayer) {
      const b = activePlayer.querySelector('.p-play'); if (b) b.textContent = '▶';
      activePlayer = null;
    }
    if (sharedAudio) {
      try {
        sharedAudio.pause();
        sharedAudio._loadedSrc = null;
        sharedAudio.removeAttribute('src');
        sharedAudio.load();
      } catch (e) {}
    }
  }
  function activatePlayer(p) {
    const audio = getSharedAudio();
    if (activePlayer && activePlayer !== p) {
      const oldBtn = activePlayer.querySelector('.p-play'); if (oldBtn) oldBtn.textContent = '▶';
      setPlayerStatus(activePlayer, '');
    }
    const src = p.dataset.src || '';
    if (audio._loadedSrc !== src) {
      activePlayer = null;
      try { audio.pause(); } catch (e) {}
      audio._loadedSrc = src;
      audio.src = src;
      audio.load();
      p._seeking = false;
      const sk = p.querySelector('.p-seek'); if (sk) sk.value = '0';
      const t = p.querySelector('.p-time'); if (t) t.textContent = '0:00';
    }
    activePlayer = p;
    audio.playbackRate = p._speed || 1;
    return audio;
  }
  function wirePlayers(root) {
    const players = Array.prototype.slice.call(root.querySelectorAll('.player'));
    players.forEach(p => {
      if (p.dataset.wired) return;
      p.dataset.wired = '1';
      const playBtn = p.querySelector('.p-play');
      const seek = p.querySelector('.p-seek');
      const speedBtn = p.querySelector('.p-speed');
      const backBtn = p.querySelector('.p-back');
      const speeds = [0.75, 1, 1.25, 1.5];
      p._speed = 1;
      p._seeking = false;
      playBtn.addEventListener('click', async () => {
        const audio = activatePlayer(p);
        if (!audio.paused) { audio.pause(); return; }
        try { await audio.play(); }
        catch (e) { setPlayerStatus(p, 'Không phát được audio — kiểm tra mạng rồi thử lại.'); }
      });
      seek.addEventListener('input', () => { if (activePlayer === p) p._seeking = true; });
      const commitSeek = () => {
        if (activePlayer !== p) return;
        const audio = getSharedAudio();
        if (isFinite(audio.duration) && audio.duration > 0) audio.currentTime = Number(seek.value) / 100 * audio.duration;
        p._seeking = false;
      };
      seek.addEventListener('change', commitSeek);
      seek.addEventListener('touchend', commitSeek);
      speedBtn.addEventListener('click', () => {
        let si = speeds.indexOf(p._speed);
        if (si < 0) si = 1;
        p._speed = speeds[(si + 1) % speeds.length];
        speedBtn.textContent = p._speed + '×';
        if (activePlayer === p) getSharedAudio().playbackRate = p._speed;
      });
      backBtn.addEventListener('click', () => {
        if (activePlayer !== p) return;
        const audio = getSharedAudio();
        audio.currentTime = Math.max(0, (audio.currentTime || 0) - 5);
      });
    });
  }
  function dockHtml() {
    return '<div class="quiz-dock"><div class="quiz-dock-inner">'
      + '<div class="dock-result" id="dockResult"></div>'
      + '<div class="dock-actions">'
      + '<button class="btn primary" id="dockCheck" type="button">Kiểm tra</button>'
      + '<button class="btn ghost" id="dockReveal" type="button">Đáp án</button>'
      + '<button class="btn ghost" id="dockReset" type="button">Làm lại</button>'
      + '</div></div></div>';
  }
  function showDock(html, cls) {
    const el = document.getElementById('dockResult');
    if (!el) return;
    el.innerHTML = html;
    el.className = 'dock-result show ' + (cls || '');
  }
  function clearDock() {
    const el = document.getElementById('dockResult');
    if (!el) return;
    el.innerHTML = '';
    el.className = 'dock-result';
  }
  function scrollToEl(el) {
    if (!el) return;
    setTimeout(() => { try { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) {} }, 80);
  }
  function markAttn(el) {
    document.querySelectorAll('.attn').forEach(x => x.classList.remove('attn'));
    if (el) el.classList.add('attn');
  }
  function pagerHtml(sec, item) {
    const items = DATA[sec].items;
    const i = items.findIndex(x => x.slug === item.slug);
    const prev = i > 0 ? items[i - 1] : null;
    const next = i < items.length - 1 ? items[i + 1] : null;
    return '<div class="pager">'
      + (prev ? '<a href="#/' + sec + '/' + prev.slug + '" class="prev"><span class="pg-label">‹ Trước</span><span class="pg-title">' + esc(prev.title) + '</span></a>' : '<span></span>')
      + (next ? '<a href="#/' + sec + '/' + next.slug + '" class="next"><span class="pg-label">Tiếp ›</span><span class="pg-title">' + esc(next.title) + '</span></a>' : '<span></span>')
      + '</div>';
  }
  function masterBtnHtml(sec, item) {
    const d = isDone(sec, item.slug);
    return '<button class="master-btn' + (d ? ' on' : '') + '" id="masterBtn" type="button" aria-pressed="' + d + '">' + (d ? '✓ Đã master' : '☆ Master') + '</button>';
  }
  function topicTopbar(sec, item) {
    const S = SECTIONS[sec];
    return topbar({ back: '#/' + sec, kicker: S.name, title: item.title, orange: S.kind === 'listening', right: masterBtnHtml(sec, item) });
  }
  function wireMaster(sec, item) {
    const btn = document.getElementById('masterBtn');
    if (!btn) return;
    btn.addEventListener('click', () => {
      const next = !isDone(sec, item.slug);
      setDone(sec, item.slug, next);
      btn.classList.toggle('on', next);
      btn.textContent = next ? '✓ Đã master' : '☆ Master';
      btn.setAttribute('aria-pressed', String(next));
      buzz(next ? 18 : 8);
      toast(next ? 'Đã đánh dấu master topic 🎉' : 'Đã bỏ đánh dấu master');
    });
  }

  /* ---------------- install ---------------- */
  function installApp() {
    if (deferredPrompt) {
      const p = deferredPrompt;
      deferredPrompt = null;
      p.prompt();
      p.userChoice.then(() => { wireInstallButtons(); }).catch(() => {});
      return;
    }
    if (isStandalone()) { toast('Ứng dụng đã được cài trên màn hình chính'); return; }
    toast('Chrome ⋮ → “Thêm vào màn hình chính” / “Cài đặt ứng dụng”');
  }
  function wireInstallButtons() {
    document.querySelectorAll('[data-install]').forEach(b => {
      b.style.display = isStandalone() ? 'none' : '';
      if (b.dataset.wired) return;
      b.dataset.wired = '1';
      b.addEventListener('click', installApp);
    });
  }

  /* =========================================================
     HOME
  ========================================================= */
  function examInfo() {
    const now = Date.now();
    const diff = EXAM_TS - now;
    if (diff > 0) {
      const h = Math.floor(diff / 3600000);
      const m = Math.floor((diff % 3600000) / 60000);
      return { hot: diff < 4 * 3600000, label: 'Thi chiều nay · giả định 13:30', value: 'còn ' + h + 'h ' + String(m).padStart(2, '0') + 'm' };
    }
    if (now - EXAM_TS < 24 * 3600000) return { hot: true, label: 'Đã đến giờ thi — bình tĩnh, làm hết sức!', value: 'Cố lên! 💙' };
    return { hot: false, label: 'Chúc mừng đã thi xong Aptis!', value: 'Nghỉ ngơi nhé' };
  }
  function startCountdown() {
    const tick = () => {
      const el = document.getElementById('countdownVal');
      if (!el) return;
      el.textContent = examInfo().value;
    };
    tick();
    countdownTimer = setInterval(tick, 30000);
  }
  function viewHome() {
    const info = examInfo();
    const lastValid = isValidLast(state.last);
    const contHref = lastValid ? '#/' + state.last.sec + '/' + state.last.slug : '#/p5/film-critics';
    const S = SECTIONS[state.last && state.last.sec] || SECTIONS.p5;
    const contKicker = lastValid ? 'Tiếp tục học' : 'Bắt đầu ngay';
    const contTitle = lastValid ? state.last.title : 'Film Critics — Reading P5';
    const contSub = lastValid ? S.name + ' · ' + S.sub : '7 heading + bản dịch từng đoạn';
    const contIcon = lastValid ? S.icon : 'P5';
    const contOrange = lastValid && S.kind === 'listening';

    const swCards = '<a class="sec-card writing" href="#/writing">'
      + '<span class="sec-ico writing">✍️</span><div class="sec-main"><div class="sec-name">Writing — Viết email</div><div class="sec-sub">Khung Q4.1/Q4.2 · 76 mẫu câu solution · 42 đề web</div>'
      + '<div class="sec-progress"><span class="pct" style="text-align:left;min-width:0">Part 1 → Part 4 → Part 2/3</span></div></div><span class="sec-chev">›</span></a>'
      + '<a class="sec-card speaking" href="#/speaking">'
      + '<span class="sec-ico speaking">🎤</span><div class="sec-main"><div class="sec-name">Speaking — Nói trôi chảy</div><div class="sec-sub">Khung P2/P3/P4 · 58 topic P4 · 51 tranh P2 · 47 cặp P3</div>'
      + '<div class="sec-progress"><span class="pct" style="text-align:left;min-width:0">Khung + câu thần chú + mẫu web</span></div></div><span class="sec-chev">›</span></a>';

    const cards = ORDER.map((key) => {
      const s = SECTIONS[key];
      const hasProg = key !== 'p1';
      const st = hasProg ? sectionStats(key) : { done: 0, total: DATA[key].items.length };
      const pct = hasProg && st.total ? Math.round(st.done / st.total * 100) : 0;
      const countText = key === 'p1' ? DATA.p1.items.length + ' câu mẹo' : st.done + '/' + st.total + ' topic';
      return '<a class="sec-card" href="#/' + key + '">'
        + '<span class="sec-ico ' + s.color + '">' + s.icon + '</span>'
        + '<div class="sec-main"><div class="sec-name">' + esc(s.name) + '</div><div class="sec-sub">' + esc(s.sub) + '</div>'
        + (hasProg ? '<div class="sec-progress"><div class="track"><i style="width:' + pct + '%"></i></div><span class="pct">' + countText + '</span></div>' : '<div class="sec-progress"><span class="pct" style="text-align:left;min-width:0">' + countText + '</span></div>')
        + '</div><span class="sec-chev">›</span></a>';
    }).join('');

    return '<section class="home-hero">'
      + '<div class="brand-line"><span class="brand"><span class="brand-logo">B2</span>Aptis ESOL · 23/12</span>'
      + '<button class="install-mini" data-install type="button">⬇ Cài app</button></div>'
      + '<h1 class="home-title">Học đúng chủ đề.<br><span class="grad">Thi tự tin hơn.</span></h1>'
      + '<p class="home-lead">Bản điện thoại tối ưu cho Android: Reading, Listening, Speaking, Writing — lọc đúng cô giao, có audio, chấm điểm ngay, bản dịch P5, 76 mẫu câu solution và cheat sheet.</p>'
      + '<div class="exam-banner' + (info.hot ? ' hot' : '') + '"><span class="exam-ico">⏳</span><div class="exam-text"><strong>' + esc(info.label) + '</strong><span>Giả định giờ thi 13:30 — nếu giờ khác cứ học theo thứ tự ưu tiên</span></div><span class="countdown" id="countdownVal">' + esc(info.value) + '</span></div>'
      + '<a class="continue-card" href="' + contHref + '"><span class="continue-ico' + (contOrange ? ' orange' : '') + '">' + contIcon + '</span><div class="continue-main"><div class="continue-label">' + contKicker + '</div><div class="continue-title">' + esc(contTitle) + '</div><div class="continue-sub">' + esc(contSub) + '</div></div><span class="continue-arrow">›</span></a>'
      + '<div class="home-quick-row">'
      + '<a class="quick-link hot" href="#/writing/solutions"><span class="ql-ico">🧩</span><span>76 mẫu solution<span class="ql-sub">Viết email Q4.2</span></span></a>'
      + '<a class="quick-link" href="#/speaking/frames"><span class="ql-ico">🎤</span><span>Khung Speaking<span class="ql-sub">P2 · P3 · P4 + thần chú</span></span></a>'
      + '<a class="quick-link" href="#/cards"><span class="ql-ico">🎴</span><span>Thẻ ghi nhớ<span class="ql-sub">Ôn nhanh trước thi</span></span></a>'
      + '<a class="quick-link" href="#/cheat"><span class="ql-ico">📌</span><span>Cheat sheet<span class="ql-sub">P5 + Listening P3 cô giáo</span></span></a>'
      + '</div>'
      + '</section>'
      + '<div class="section-heading"><h2>Chọn kỹ năng</h2><span>Đã master ' + totalStats().done + '/' + totalStats().total + ' topic Đọc &amp; Nghe</span></div>'
      + '<div class="sec-grid">' + swCards + cards + '</div>'
      + '<div class="home-note"><strong>Mẹo dùng nhanh:</strong> bấm từng topic để làm ngay; nút <strong>☆ Master</strong> lưu tiến độ trên máy. Cài app qua nút <strong>⬇ Cài app</strong> (hoặc Chrome ⋮ → Thêm vào màn hình chính) để học như app thật, kể cả khi mất mạng (audio cần mạng).<br><br><strong>Mới:</strong> tab <strong>Viết</strong> có 76 mẫu câu solution + khung email + 42 đề web; tab <strong>Nói</strong> có khung Part 2/3/4, câu thần chú và thư viện mẫu web; <strong>Cheat sheet</strong> đã thêm từ khóa P5 + mẹo Listening P3 nguyên văn Word của cô.</div>';
  }
  function wireHome() { wireInstallButtons(); }

  /* =========================================================
     SECTION LIST
  ========================================================= */
  function topicCard(sec, item, idx, tags) {
    const d = isDone(sec, item.slug);
    return '<a class="topic-card" href="#/' + sec + '/' + item.slug + '">'
      + '<span class="tc-num">' + String(idx).padStart(2, '0') + '</span>'
      + '<div class="tc-body"><div class="tc-title">' + esc(item.title) + '</div><div class="tc-tags">' + tags + '</div></div>'
      + '<span class="tc-check' + (d ? ' done' : '') + '">✓</span></a>';
  }
  function viewSection(sec) {
    const S = SECTIONS[sec];
    const items = DATA[sec].items;
    let body = '';
    const orange = S.kind === 'listening';
    if (sec === 'p5' || sec === 'r4') {
      const groups = [];
      items.forEach(it => { if (!groups.includes(it.group)) groups.push(it.group); });
      body = groups.map(g => {
        const list = items.filter(it => it.group === g);
        return '<div class="group-label">' + esc(g) + '</div><div class="topic-list">'
          + list.map(it => {
            const idx = items.indexOf(it) + 1;
            let tags = '';
            if (sec === 'p5') tags = '<span class="tc-tag blue">' + esc(g) + '</span><span class="tc-tag">7 heading</span>';
            else tags = (it.variant ? '<span class="tc-tag blue">' + esc(it.variant) + '</span>' : '') + '<span class="tc-tag">3 cặp + 1 lẻ</span>';
            return topicCard(sec, it, idx, tags);
          }).join('') + '</div>';
      }).join('');
    } else if (sec === 'r23') {
      body = '<div class="topic-list">' + items.map((it, i) => topicCard(sec, it, i + 1, '<span class="tc-tag blue">' + (it.part === 'part3' ? 'Part 3' : 'Part 2') + '</span><span class="tc-tag">Câu 0 + 5 câu</span>')).join('') + '</div>';
    } else if (sec === 'l3') {
      const banner = '<a class="teacher-banner" href="#/l3/meo-co-giao"><span class="tb-ico">📖</span><div class="tb-main"><strong>Mẹo cô giáo Q15 — nguyên văn Word (21.12.26)</strong><span>17 topic · thơ / cách đọc dễ nhớ của cô · nam nói trước &amp; nữ nói trước</span></div><span class="tb-arrow">›</span></a>';
      body = banner + '<div class="topic-list">' + items.map((it, i) => {
        const t = teacherL3Topic(it.slug);
        const tags = '<span class="tc-tag orange">Mẹo cô</span>' + (t ? '<span class="tc-tag' + (t.group === 'female' ? ' warn' : '') + '">' + (t.group === 'female' ? 'Nữ nói trước' : 'Nam nói trước') + '</span>' : '');
        return topicCard(sec, it, i + 1, tags);
      }).join('') + '</div>';
    } else if (sec === 'l2') {
      body = '<div class="topic-list">' + items.map((it, i) => topicCard(sec, it, i + 1, '<span class="tc-tag orange">4 người nói</span><span class="tc-tag">6 ý kiến</span>')).join('') + '</div>';
    } else if (sec === 'l4') {
      body = '<div class="filter-row"><div class="segmented" id="l4Seg">'
        + '<button type="button" class="seg-btn' + (l4Filter.mode === 'priority' ? ' on' : '') + '" data-mode="priority">Ưu tiên 25</button>'
        + '<button type="button" class="seg-btn' + (l4Filter.mode === 'all' ? ' on' : '') + '" data-mode="all">Tất cả 71</button>'
        + '</div></div>'
        + '<div class="search-row"><div class="search-box"><input id="l4Search" type="search" placeholder="Tìm topic Listening P4..." value="' + esc(l4Filter.q) + '" autocomplete="off"></div></div>'
        + '<div class="topic-list-wrap"><div class="topic-list" id="l4List"></div></div>';
    }
    return topbar({ back: '#/', kicker: S.name, title: S.name, orange: orange })
      + '<div class="section-top"><h1>' + esc(S.name) + ' <span style="color:var(--muted);font-weight:600;font-size:15px">— ' + esc(S.sub) + '</span></h1>'
      + '<p class="desc">' + esc(S.desc) + '</p>'
      + (sec !== 'p1' ? progressBar(sec) : '')
      + '</div>'
      + (sec !== 'p1' ? '<div class="topic-list-wrap">' + body + '</div>' : '<div class="section-top">' + body + '</div>')
      + '<div style="height:16px"></div>';
  }
  function l4ListHtml() {
    const items = DATA.l4.items;
    const q = norm(l4Filter.q.trim());
    let list = items.filter(it => {
      if (l4Filter.mode === 'priority' && !it.priority) return false;
      if (q && !norm(it.title).includes(q)) return false;
      return true;
    });
    if (!list.length) return '<div class="note-card">Không tìm thấy topic nào. Thử từ khóa khác hoặc chọn “Tất cả 71”.</div>';
    return list.map(it => {
      const idx = items.indexOf(it) + 1;
      const tags = (it.priority ? '<span class="tc-tag warn">Ưu tiên quét</span>' : '') + '<span class="tc-tag orange">2 câu · đoạn dài</span>';
      return topicCard('l4', it, idx, tags);
    }).join('');
  }
  function wireSection(sec) {
    if (sec === 'l4') {
      const listEl = document.getElementById('l4List');
      const renderList = () => { if (listEl) listEl.innerHTML = l4ListHtml(); };
      renderList();
      const search = document.getElementById('l4Search');
      if (search) search.addEventListener('input', () => { l4Filter.q = search.value; renderList(); });
      const seg = document.getElementById('l4Seg');
      if (seg) seg.addEventListener('click', e => {
        const b = e.target.closest('.seg-btn');
        if (!b) return;
        l4Filter.mode = b.dataset.mode;
        seg.querySelectorAll('.seg-btn').forEach(x => x.classList.toggle('on', x === b));
        renderList();
      });
    }
  }

  /* =========================================================
     P1 SECTION
  ========================================================= */
  function viewP1() {
    const S = SECTIONS.p1;
    const items = DATA.p1.items;
    const cards = items.map((it, i) => {
      const opts = it.options.map((o, oi) => '<li>' + String.fromCharCode(65 + oi) + '. ' + esc(o) + '</li>').join('');
      return '<article class="card p1-card" data-i="' + i + '">'
        + '<div class="card-head"><span class="pill warn">' + esc(it.id) + '</span><span class="pill orange">cue: ' + esc(it.cue) + '</span></div>'
        + playerHtml(it.audioUrl, 'Audio câu ' + it.id)
        + '<div class="q-text" style="margin-top:8px">' + esc(it.question) + '</div>'
        + '<ol class="options-list">' + opts + '</ol>'
        + '<details class="acc" style="margin-top:8px"><summary>Đáp án + transcript</summary><div class="acc-body"><strong style="color:var(--ok)">Đáp án: ' + esc(it.correctAnswer) + '</strong><br><span class="vi">' + nl2br(it.transcript) + '</span></div></details>'
        + '</article>';
    }).join('');
    return topbar({ back: '#/', kicker: 'Listening P1 · Mẹo cô cho', title: 'Listening P1', orange: true })
      + '<div class="section-top"><h1>Listening P1 <span style="color:var(--muted);font-weight:600;font-size:15px">— Mẹo cô cho</span></h1>'
      + '<p class="desc">' + esc(S.desc) + ' Nghe audio và mở “Đáp án + transcript” để đối chiếu.</p>'
      + '<div class="note-card warn"><strong>Mẹo:</strong> câu nào có <strong>“theatre”</strong> → chọn; câu hỏi giờ hẹn → để ý <strong>5:30 / 6:30 / 7:30 pm</strong>. P1 đầy đủ 399 câu luyện thêm trên web.</div>'
      + '</div><div class="topic-list-wrap"><div class="topic-list">' + cards + '</div></div><div style="height:16px"></div>';
  }

  /* =========================================================
     TOPIC DISPATCH
  ========================================================= */
  function viewTopic(sec, item) {
    let body = '';
    if (sec === 'p5') body = p5Body(item);
    else if (sec === 'r23') body = r23Body(item);
    else if (sec === 'r4') body = r4Body(item);
    else if (sec === 'l3') body = l3Body(item);
    else if (sec === 'l2') body = l2Body(item);
    else if (sec === 'l4') body = l4Body(item);
    return topicTopbar(sec, item) + '<div class="topic-body">' + body + '</div>' + pagerHtml(sec, item) + dockHtml();
  }
  function wireTopic(sec, item) {
    wireMaster(sec, item);
    wirePlayers(document);
    if (sec === 'p5') wireP5(item);
    else if (sec === 'r23') wireR23(item);
    else if (sec === 'r4') wireR4(item);
    else if (sec === 'l3') wireL3(item);
    else if (sec === 'l2') wireL2(item);
    else if (sec === 'l4') wireL4(item);
  }

  /* =========================================================
     P5 — HEADING MATCHING
  ========================================================= */
  function p5Body(item) {
    const opts = seededShuffle(item.headings, item.slug);
    const optHtml = '<option value="">— Chọn heading cho đoạn này —</option>' + opts.map(h => '<option value="' + esc(h) + '">' + esc(h) + '</option>').join('');
    const cards = item.paragraphs.map((p, i) => {
      return '<article class="card para-card" data-i="' + i + '">'
        + '<div class="card-head"><span class="pill blue">Đoạn ' + p.id + '</span><button type="button" class="mini-btn trans-btn" data-i="' + i + '" aria-expanded="false">🌐 Dịch</button></div>'
        + '<p class="en-text">' + esc(p.text) + '</p>'
        + '<div class="vi-box" id="p5vi-' + i + '" hidden><span class="vi-label">Bản dịch</span>' + esc(p.text_vi || '') + '</div>'
        + '<select class="select p5-select" data-i="' + i + '" aria-label="Chọn heading cho đoạn ' + p.id + '">' + optHtml + '</select>'
        + '<div class="fb" data-fb="' + i + '"></div></article>';
    }).join('');
    const tp5 = (CONTENT.teacherP5 || {})[item.title];
    const key = '<details class="acc"><summary>Xem nhanh thứ tự 7 heading + tiếng Việt</summary><div class="acc-body">'
      + (tp5 ? '<p class="lead-note"><span class="teacher-tag co">CÔ GIÁO</span> Từ khóa cô theo thứ tự:</p><ol class="key-order teacher-order">'
        + tp5.keywords.map((k, i) => '<li><strong>' + esc(k) + '</strong><span class="vi">' + esc((tp5.vi || [])[i] || '') + '</span></li>').join('')
        + '</ol><div class="group-label" style="margin-top:10px">Heading web đầy đủ + VI</div>' : '')
      + '<ol class="key-order">'
      + item.paragraphs.map(p => '<li><strong>' + esc(p.heading) + '</strong><span class="vi">' + esc(p.heading_vi) + '</span></li>').join('')
      + '</ol></div></details>';
    return '<div class="note-card warn"><strong>⚠️ Web thiếu 1 heading nhiễu:</strong> web chỉ có 7 heading cho 7 đoạn; đề thi thật có <strong>8 heading</strong> (thêm 1 nhiễu). Học đúng 7 heading dưới đây; gặp heading lạ → loại.</div>'
      + '<div class="toolbar-row" style="padding:0"><button type="button" class="mini-btn" id="p5TransAll">🌐 Dịch tất cả đoạn</button><button type="button" class="mini-btn" id="p5HideVi">Ẩn bản dịch</button></div>'
      + key + cards;
  }
  function wireP5(item) {
    const selects = Array.from(document.querySelectorAll('.p5-select'));
    const cards = Array.from(document.querySelectorAll('.para-card'));
    const btns = Array.from(document.querySelectorAll('.trans-btn'));
    function setVi(i, show) {
      const box = document.getElementById('p5vi-' + i);
      const btn = document.querySelector('.trans-btn[data-i="' + i + '"]');
      if (!box || !btn) return;
      box.hidden = !show;
      btn.textContent = show ? 'Ẩn bản dịch' : '🌐 Dịch';
      btn.classList.toggle('active', show);
      btn.setAttribute('aria-expanded', show ? 'true' : 'false');
    }
    btns.forEach(b => b.addEventListener('click', () => {
      const i = Number(b.dataset.i);
      const box = document.getElementById('p5vi-' + i);
      if (box) setVi(i, box.hidden);
    }));
    const allBtn = document.getElementById('p5TransAll');
    if (allBtn) allBtn.addEventListener('click', () => item.paragraphs.forEach((_, i) => setVi(i, true)));
    const hideBtn = document.getElementById('p5HideVi');
    if (hideBtn) hideBtn.addEventListener('click', () => item.paragraphs.forEach((_, i) => setVi(i, false)));
    function fb(i, html, cls) {
      const el = document.querySelector('.para-card[data-i="' + i + '"] .fb');
      el.innerHTML = html || ''; el.className = 'fb ' + (cls || '');
    }
    selects.forEach((s, i) => s.addEventListener('change', () => {
      s.classList.remove('ok', 'bad');
      cards[i].classList.remove('ok', 'bad', 'attn');
      fb(i, '', '');
      clearDock();
    }));
    document.getElementById('dockCheck').addEventListener('click', () => {
      let correct = 0, firstBad = null;
      selects.forEach((s, i) => {
        const p = item.paragraphs[i];
        const ok = s.value === p.heading;
        s.classList.toggle('ok', ok); s.classList.toggle('bad', !ok);
        cards[i].classList.toggle('ok', ok); cards[i].classList.toggle('bad', !ok);
        if (ok) { correct++; fb(i, '✓ Đúng', 'ok'); }
        else {
          if (!firstBad) firstBad = cards[i];
          fb(i, '✗ Đáp án: <strong>' + esc(p.heading) + '</strong><span class="vi">' + esc(p.heading_vi) + '</span>', 'bad');
        }
      });
      if (correct === 7) { showDock('✓ Đúng 7/7 heading — master topic này rồi!', 'ok'); buzz(25); }
      else { showDock('Đúng <strong>' + correct + '/7</strong> — xem các đoạn màu đỏ rồi bấm Làm lại nhé.', 'bad'); markAttn(firstBad); scrollToEl(firstBad); }
    });
    document.getElementById('dockReveal').addEventListener('click', () => {
      selects.forEach((s, i) => {
        const p = item.paragraphs[i];
        s.value = p.heading; s.classList.remove('bad'); s.classList.add('ok');
        cards[i].classList.remove('bad', 'attn'); cards[i].classList.add('ok');
        fb(i, 'Đáp án: <strong>' + esc(p.heading) + '</strong><span class="vi">' + esc(p.heading_vi) + '</span>', 'ok');
      });
      showDock('Đã hiện đáp án — bấm Làm lại để tự kiểm tra.', 'warn');
    });
    document.getElementById('dockReset').addEventListener('click', () => {
      selects.forEach((s, i) => { s.value = ''; s.classList.remove('ok', 'bad'); cards[i].classList.remove('ok', 'bad', 'attn'); fb(i, '', ''); });
      clearDock();
    });
  }

  /* =========================================================
     R2+3 — ORDER SENTENCES
  ========================================================= */
  function r23Body(item) {
    const bank = seededShuffle(item.sentences.map((_, i) => i), item.slug);
    const buttons = bank.map(i => '<button type="button" class="sent-btn" data-idx="' + i + '"><span class="sb-n">' + (i + 1) + '</span><span>' + esc(item.sentences[i]) + '</span></button>').join('');
    const key = '<details class="acc" id="r23Key"><summary>Đáp án nhanh + dịch + giải thích</summary><div class="acc-body"><ol class="key-order" start="0">'
      + '<li><strong>' + esc(item.fixed) + '</strong><span class="vi">' + esc(item.fixed_vi) + '</span></li>'
      + item.sentences.map((s, i) => '<li><strong>' + esc(s) + '</strong><span class="vi">' + esc(item.sentences_vi[i] || '') + '</span></li>').join('')
      + '</ol>' + (item.explanation ? '<p style="margin:9px 0 0;font-size:12px;color:var(--muted)"><strong>Vì sao:</strong> ' + esc(item.explanation) + '</p>' : '') + '</div></details>';
    return '<div class="card fixed-box"><span class="pill blue">Câu 0 · Cố định</span><p>' + esc(item.fixed) + '</p><span class="vi">' + esc(item.fixed_vi) + '</span></div>'
      + '<div class="order-panel"><div class="order-panel-head"><span>Thứ tự của bạn (1 → 5)</span><button type="button" class="mini-btn" id="r23Undo">↩ Xóa câu cuối</button></div><ol class="order-list" id="r23Order"></ol></div>'
      + '<div class="sentence-bank" id="r23Bank">' + buttons + '</div>'
      + key;
  }
  function wireR23(item) {
    let order = [];
    const bank = Array.from(document.querySelectorAll('.sent-btn'));
    const orderEl = document.getElementById('r23Order');
    function renderOrder(marks) {
      if (!order.length) orderEl.innerHTML = '<li class="placeholder">Bấm các câu bên dưới để xếp vào vị trí 1 → 5</li>';
      else {
        orderEl.innerHTML = order.map((idx, pos) => {
          let cls = 'order-slot';
          let mark = '';
          if (marks) { const ok = idx === pos; cls += ok ? ' ok' : ' bad'; mark = '<span class="slot-mark">' + (ok ? '✓' : '✗') + '</span>'; }
          return '<li class="' + cls + '"><span class="slot-n">' + (pos + 1) + '</span><span>' + esc(item.sentences[idx]) + '</span>' + mark + '</li>';
        }).join('');
      }
      bank.forEach(b => {
        const idx = Number(b.dataset.idx);
        const picked = order.indexOf(idx) >= 0;
        b.disabled = picked;
        b.classList.toggle('picked', picked);
      });
    }
    bank.forEach(b => b.addEventListener('click', () => {
      if (order.length >= 5) return;
      const idx = Number(b.dataset.idx);
      if (order.indexOf(idx) >= 0) return;
      order.push(idx); buzz(6); clearDock(); renderOrder(false);
    }));
    document.getElementById('r23Undo').addEventListener('click', () => {
      order.pop(); clearDock(); renderOrder(false);
    });
    document.getElementById('dockCheck').addEventListener('click', () => {
      if (order.length < 5) { showDock('Hãy xếp đủ 5 câu trước khi kiểm tra (bấm từng câu trong ngân hàng).', 'warn'); return; }
      let correct = 0;
      order.forEach((idx, pos) => { if (idx === pos) correct++; });
      renderOrder(true);
      if (correct === 5) { showDock('✓ Đúng 5/5 vị trí — master topic này rồi!', 'ok'); buzz(25); }
      else {
        showDock('Đúng <strong>' + correct + '/5</strong> vị trí — xem các ô đỏ, bấm Làm lại rồi thử lại nhé.', 'bad');
        const bad = orderEl.querySelector('.order-slot.bad');
        markAttn(bad); scrollToEl(orderEl);
      }
    });
    document.getElementById('dockReveal').addEventListener('click', () => {
      order = [0, 1, 2, 3, 4]; renderOrder(true);
      showDock('Đã hiện thứ tự đúng — bấm Làm lại để tự xếp.', 'warn');
    });
    document.getElementById('dockReset').addEventListener('click', () => {
      order = []; clearDock(); renderOrder(false);
      const k = document.getElementById('r23Key'); if (k) k.open = false;
    });
    renderOrder(false);
  }

  /* =========================================================
     P4 — MATCH OPINIONS
  ========================================================= */
  function r4PairsText(item) {
    const groups = {};
    item.questions.forEach((q, i) => {
      if (!groups[q.answerId]) groups[q.answerId] = { name: q.answerName, qs: [] };
      groups[q.answerId].qs.push(i + 1);
    });
    return item.passages.map(p => {
      const g = groups[p.id];
      return p.name + ': ' + (g ? 'câu ' + g.qs.join(', ') : 'không có');
    }).join(' • ');
  }
  function r4Body(item) {
    const tabs = item.passages.map((p, i) => '<button type="button" class="person-tab' + (i === 0 ? ' on' : '') + '" data-person="' + i + '">' + esc(p.name) + '</button>').join('');
    const qs = item.questions.map((q, i) => {
      const btns = item.passages.map(p => '<button type="button" class="ans-btn" data-q="' + i + '" data-pid="' + p.id + '">' + esc(p.name) + '</button>').join('');
      return '<div class="q-card" data-i="' + i + '"><div class="q-text"><span class="q-n">' + (i + 1) + '.</span>' + esc(q.text) + '</div><div class="answers-row">' + btns + '</div><div class="q-fb" data-fb="' + i + '"></div></div>';
    }).join('');
    const key = '<details class="acc" id="r4Key"><summary>Đáp án nhanh + cặp đáp án (3 cặp + 1 lẻ)</summary><div class="acc-body"><ol class="key-order">'
      + item.questions.map((q, i) => '<li><strong>' + esc(q.answerName) + '</strong> — ' + esc(q.text) + '</li>').join('')
      + '</ol><p style="margin:8px 0 0;font-size:12px;color:var(--muted)"><strong>Cặp:</strong> ' + esc(r4PairsText(item)) + '</p></div></details>';
    return '<div class="note-card reading"><strong>Mẹo:</strong> đọc 4 đoạn của James, Emily, William, Olivia rồi chọn người cho từng câu. 7 câu = <strong>3 cặp + 1 câu lẻ</strong>.</div>'
      + '<div class="tabs-scroll" id="r4Tabs">' + tabs + '</div>'
      + '<div class="passage-box" id="r4Passage"><div class="person-name"></div><div class="passage-text"></div></div>'
      + qs + key;
  }
  function wireR4(item) {
    const selected = {};
    const tabs = Array.from(document.querySelectorAll('#r4Tabs .person-tab'));
    const pBox = document.getElementById('r4Passage');
    function showPassage(i) {
      const p = item.passages[i];
      pBox.querySelector('.person-name').textContent = p.name;
      pBox.querySelector('.passage-text').textContent = p.content;
      tabs.forEach((t, k) => t.classList.toggle('on', k === i));
    }
    tabs.forEach((t, i) => t.addEventListener('click', () => showPassage(i)));
    showPassage(0);
    function qCard(i) { return document.querySelector('.q-card[data-i="' + i + '"]'); }
    function fb(i, html, cls) {
      const el = qCard(i).querySelector('.q-fb');
      el.innerHTML = html || ''; el.className = 'q-fb ' + (cls || '');
    }
    document.querySelectorAll('.ans-btn').forEach(b => b.addEventListener('click', () => {
      const qi = Number(b.dataset.q);
      selected[qi] = b.dataset.pid;
      qCard(qi).querySelectorAll('.ans-btn').forEach(x => x.classList.toggle('sel', x === b));
      qCard(qi).classList.remove('ok', 'bad', 'attn');
      fb(qi, '', '');
      clearDock();
      buzz(5);
    }));
    document.getElementById('dockCheck').addEventListener('click', () => {
      let correct = 0, firstBad = null;
      item.questions.forEach((q, i) => {
        const card = qCard(i);
        const chosen = selected[i];
        const isRight = chosen === q.answerId;
        card.classList.toggle('ok', isRight); card.classList.toggle('bad', !isRight);
        card.querySelectorAll('.ans-btn').forEach(b => {
          b.classList.remove('ok', 'bad', 'reveal', 'sel');
          if (b.dataset.pid === q.answerId) b.classList.add('ok');
          else if (b.dataset.pid === chosen) b.classList.add('bad');
        });
        if (isRight) { correct++; fb(i, '✓ Đúng — ' + esc(q.answerName), 'ok'); }
        else { if (!firstBad) firstBad = card; fb(i, '✗ Đáp án: <strong>' + esc(q.answerName) + '</strong>', 'bad'); }
      });
      if (correct === item.questions.length) { showDock('✓ Đúng 7/7 — master topic này rồi!', 'ok'); buzz(25); }
      else {
        showDock('Đúng <strong>' + correct + '/7</strong> — xem câu đỏ & cặp đáp án, bấm Làm lại thử lại nhé.', 'bad');
        markAttn(firstBad); scrollToEl(firstBad);
      }
    });
    document.getElementById('dockReveal').addEventListener('click', () => {
      item.questions.forEach((q, i) => {
        selected[i] = q.answerId;
        const card = qCard(i);
        card.classList.remove('bad', 'attn'); card.classList.add('ok');
        card.querySelectorAll('.ans-btn').forEach(b => {
          b.classList.remove('sel', 'bad', 'ok');
          if (b.dataset.pid === q.answerId) b.classList.add('reveal');
        });
        fb(i, 'Đáp án: <strong>' + esc(q.answerName) + '</strong>', 'ok');
      });
      const k = document.getElementById('r4Key'); if (k) k.open = true;
      showDock('Đã hiện đáp án — bấm Làm lại để tự kiểm tra.', 'warn');
    });
    document.getElementById('dockReset').addEventListener('click', () => {
      Object.keys(selected).forEach(k => delete selected[k]);
      item.questions.forEach((_, i) => {
        const card = qCard(i);
        card.classList.remove('ok', 'bad', 'attn');
        card.querySelectorAll('.ans-btn').forEach(b => b.classList.remove('sel', 'ok', 'bad', 'reveal'));
        fb(i, '', '');
      });
      const k = document.getElementById('r4Key'); if (k) k.open = false;
      clearDock();
    });
  }

  /* =========================================================
     LISTENING P3 — MẸO CÔ GIÁO (NGUYÊN VĂN WORD)
  ========================================================= */
  function viewL3Teacher() {
    const T = CONTENT.teacherListeningP3 || {};
    return topbar({ back: '#/l3', kicker: 'Listening P3 · Question 15', title: 'Mẹo cô giáo (nguyên văn Word)', orange: true })
      + '<div class="section-top"><h1>Mẹo cô giáo Q15 <span style="color:var(--muted);font-weight:600;font-size:15px">— nguyên văn Word</span></h1>'
      + '<p class="desc">Chép nguyên văn từ <strong>' + esc(T.source || '') + '</strong> — không sửa từ ngữ, không diễn giải lại.</p>'
      + '<div class="note-card warn"><strong>Cô ghi:</strong> ' + esc(T.intro || '') + '<br><strong>Mã cô quy ước:</strong> ' + (T.legend || []).map(esc).join(' · ') + '</div></div>'
      + '<div class="topic-list-wrap">'
      + (T.maleTopics || []).map(function (t) { return teacherL3TopicCard(t); }).join('')
      + '<div class="group-label">' + esc(T.femaleIntro || '') + '</div>'
      + (T.femaleTopics || []).map(function (t) { return teacherL3TopicCard(t); }).join('')
      + '<div class="note-card" style="margin-top:10px;font-size:11.8px">Nguồn: <strong>' + esc(T.source || '') + '</strong>. Bấm “Luyện topic” để mở bài nghe tương ứng.</div>'
      + '</div><div style="height:18px"></div>';
  }

  /* =========================================================
     LISTENING P3 — OPINION MATCH
  ========================================================= */
  const PILL = { Man: 'M', Woman: 'W', Both: 'B' };
  function pills(arr) {
    return '<span class="ans-pills">' + (arr || []).map(x => '<span class="ap ' + PILL[x] + '">' + PILL[x] + '</span>').join('') + '</span>';
  }
  function l3Body(item) {
    const teacher = teacherL3Topic(item.slug);
    const rows = item.questions.map((q, i) => {
      const clean = String(q).replace(/^\s*\d+\.\s*/, '');
      const btns = '<button type="button" class="ans-btn" data-q="' + i + '" data-val="Man">Man (M)</button>'
        + '<button type="button" class="ans-btn" data-q="' + i + '" data-val="Woman">Woman (W)</button>'
        + '<button type="button" class="ans-btn" data-q="' + i + '" data-val="Both">Both (B)</button>';
      return '<div class="q-card" data-i="' + i + '"><div class="q-text"><span class="q-n">' + (i + 1) + '.</span>' + esc(clean) + '</div><div class="answers-row">' + btns + '</div><div class="q-fb" data-fb="' + i + '"></div></div>';
    }).join('');
    const mnHtml = teacher
      ? '<div class="mnemonic teacher-mnemonic"><div class="mnemonic-title">📖 Mẹo cô giáo — nguyên văn Word</div>'
        + '<div class="mnemonic-sub">' + (teacher.group === 'female' ? esc(TL3.femaleIntro || '') : esc(TL3.intro || '')) + '</div>'
        + '<div class="teacher-quote">' + teacherL3LinesHtml(teacher) + '</div>'
        + '<div class="teacher-rule"><strong>Mã cô quy ước:</strong> ' + (TL3.legend || []).map(esc).join(' · ') + '</div>'
        + '<div class="tc-tags" style="margin-top:8px"><a class="tc-tag warn" href="#/l3/meo-co-giao" style="text-decoration:none">Xem toàn bộ 17 mẹo cô →</a></div></div>'
      : '<div class="note-card">Cô chưa ghi mẹo riêng cho topic này trong Word.</div>';
    return (item.note ? '<div class="note-card warn">⚠️ ' + esc(item.note) + '</div>' : '')
      + playerHtml(item.audioUrl, 'Audio · ' + item.title)
      + (item.description ? '<p class="note-card">' + esc(item.description) + '</p>' : '')
      + rows + mnHtml
      + '<details class="acc"><summary>Transcript bài nghe</summary><div class="acc-body"><div class="vi" style="font-style:normal;white-space:pre-wrap">' + nl2br(item.transcript) + '</div></div></details>';
  }
  function wireL3(item) {
    const selected = {};
    const cards = () => Array.from(document.querySelectorAll('.q-card[data-i]'));
    function card(i) { return document.querySelector('.q-card[data-i="' + i + '"]'); }
    function fb(i, html, cls) { const el = card(i).querySelector('.q-fb'); el.innerHTML = html || ''; el.className = 'q-fb ' + (cls || ''); }
    document.querySelectorAll('.ans-btn').forEach(b => b.addEventListener('click', () => {
      const qi = Number(b.dataset.q);
      selected[qi] = b.dataset.val;
      card(qi).querySelectorAll('.ans-btn').forEach(x => x.classList.toggle('sel', x === b));
      card(qi).classList.remove('ok', 'bad', 'attn');
      fb(qi, '', ''); clearDock(); buzz(5);
    }));
    document.getElementById('dockCheck').addEventListener('click', () => {
      let correct = 0, firstBad = null;
      item.questions.forEach((_, i) => {
        const c = card(i);
        const ans = item.correctAnswer[i];
        const chosen = selected[i];
        const isRight = chosen === ans;
        c.classList.toggle('ok', isRight); c.classList.toggle('bad', !isRight);
        c.querySelectorAll('.ans-btn').forEach(b => {
          b.classList.remove('sel', 'ok', 'bad', 'reveal');
          if (b.dataset.val === ans) b.classList.add('ok');
          else if (b.dataset.val === chosen) b.classList.add('bad');
        });
        if (isRight) { correct++; fb(i, '✓ Đúng', 'ok'); }
        else { if (!firstBad) firstBad = c; fb(i, '✗ Đáp án: <strong>' + ans + '</strong>', 'bad'); }
      });
      if (correct === 4) { showDock('✓ Đúng 4/4 — xong topic này!', 'ok'); buzz(25); }
      else { showDock('Đúng <strong>' + correct + '/4</strong> — đối chiếu mẹo cô giáo bên dưới rồi Làm lại nhé.', 'bad'); markAttn(firstBad); scrollToEl(firstBad); }
    });
    document.getElementById('dockReveal').addEventListener('click', () => {
      item.questions.forEach((_, i) => {
        const c = card(i); const ans = item.correctAnswer[i];
        selected[i] = ans;
        c.classList.remove('bad', 'attn'); c.classList.add('ok');
        c.querySelectorAll('.ans-btn').forEach(b =>b.classList.remove('sel', 'bad', 'ok'));
        const right = c.querySelector('.ans-btn[data-val="' + ans + '"]');
        if (right) right.classList.add('reveal');
        fb(i, 'Đáp án: <strong>' + ans + '</strong>', 'ok');
      });
      showDock('Đã hiện đáp án — bấm Làm lại để tự làm.', 'warn');
    });
    document.getElementById('dockReset').addEventListener('click', () => {
      Object.keys(selected).forEach(k => delete selected[k]);
      item.questions.forEach((_, i) => {
        const c = card(i);
        c.classList.remove('ok', 'bad', 'attn');
        c.querySelectorAll('.ans-btn').forEach(b => b.classList.remove('sel', 'ok', 'bad', 'reveal'));
        fb(i, '', '');
      });
      clearDock();
    });
  }

  /* =========================================================
     LISTENING P2 — MATCH SPEAKERS
  ========================================================= */
  function l2Body(item) {
    const optHtml = '<option value="">— Chọn ý kiến —</option>' + item.options.map((o, i) => '<option value="' + i + '">' + String.fromCharCode(65 + i) + '. ' + esc(o) + '</option>').join('');
    const cards = item.speakers.map((sp, i) => {
      return '<article class="card l2-card" data-i="' + i + '">'
        + '<div class="card-head"><span class="pill orange">' + esc(sp.label) + '</span></div>'
        + '<select class="select l2-select" data-i="' + i + '">' + optHtml + '</select>'
        + '<div class="fb" data-fb="' + i + '"></div>'
        + '<details class="acc" style="margin-top:9px"><summary>Lời giải / câu nói của ' + esc(sp.label) + '</summary><div class="acc-body"><p style="margin:0;font-size:12.4px;color:var(--muted);line-height:1.6">' + nl2br(sp.explanation) + '</p></div></details>'
        + '</article>';
    }).join('');
    const key = '<details class="acc"><summary>Đáp án nhanh</summary><div class="acc-body"><div class="cheat-key-list">'
      + item.speakers.map(sp => '<div class="cheat-key-item"><span class="ck-label">' + esc(sp.label) + '</span><strong>' + String.fromCharCode(65 + sp.answerIndex) + '. ' + esc(sp.correctText) + '</strong></div>').join('')
      + '</div></div></details>';
    return '<div class="note-card">Nghe 4 người nói và chọn ý kiến phù hợp. Cô nói chỉ cần <strong>1 đáp án chắc chắn</strong> mỗi topic — nhưng học đủ 4/4 càng an toàn.</div>'
      + playerHtml(item.audioUrl, 'Audio · ' + item.title) + cards + key;
  }
  function wireL2(item) {
    const selects = Array.from(document.querySelectorAll('.l2-select'));
    const cards = Array.from(document.querySelectorAll('.l2-card'));
    function fb(i, html, cls) { const el = document.querySelector('.l2-card[data-i="' + i + '"] .fb'); el.innerHTML = html || ''; el.className = 'fb ' + (cls || ''); }
    selects.forEach((s, i) => s.addEventListener('change', () => {
      s.classList.remove('ok', 'bad'); cards[i].classList.remove('ok', 'bad', 'attn'); fb(i, '', ''); clearDock();
    }));
    document.getElementById('dockCheck').addEventListener('click', () => {
      let correct = 0, firstBad = null;
      selects.forEach((s, i) => {
        const sp = item.speakers[i];
        const ok = s.value !== '' && Number(s.value) === sp.answerIndex;
        s.classList.toggle('ok', ok); s.classList.toggle('bad', !ok);
        cards[i].classList.toggle('ok', ok); cards[i].classList.toggle('bad', !ok);
        if (ok) { correct++; fb(i, '✓ Đúng — ' + String.fromCharCode(65 + sp.answerIndex) + '. ' + esc(sp.correctText), 'ok'); }
        else {
          if (!firstBad) firstBad = cards[i];
          fb(i, '✗ Đáp án: <strong>' + String.fromCharCode(65 + sp.answerIndex) + '. ' + esc(sp.correctText) + '</strong>', 'bad');
        }
      });
      if (correct === 4) { showDock('✓ Đúng 4/4 người nói — xong topic này!', 'ok'); buzz(25); }
      else { showDock('Đúng <strong>' + correct + '/4</strong> — xem lời giải từng người bên dưới rồi thử lại.', 'bad'); markAttn(firstBad); scrollToEl(firstBad); }
    });
    document.getElementById('dockReveal').addEventListener('click', () => {
      selects.forEach((s, i) => {
        const sp = item.speakers[i];
        s.value = String(sp.answerIndex); s.classList.remove('bad'); s.classList.add('ok');
        cards[i].classList.remove('bad', 'attn'); cards[i].classList.add('ok');
        fb(i, 'Đáp án: <strong>' + String.fromCharCode(65 + sp.answerIndex) + '. ' + esc(sp.correctText) + '</strong>', 'ok');
      });
      showDock('Đã hiện đáp án — bấm Làm lại để tự làm.', 'warn');
    });
    document.getElementById('dockReset').addEventListener('click', () => {
      selects.forEach((s, i) => { s.value = ''; s.classList.remove('ok', 'bad'); cards[i].classList.remove('ok', 'bad', 'attn'); fb(i, '', ''); });
      clearDock();
    });
  }

  /* =========================================================
     LISTENING P4 — LONG MONOLOGUE
  ========================================================= */
  function l4Body(item) {
    const qs = item.questions.map((q, qi) => {
      const opts = q.options.map((o, oi) => '<button type="button" class="option-btn" data-q="' + qi + '" data-oi="' + oi + '"><span class="opt-letter">' + String.fromCharCode(65 + oi) + '</span><span>' + esc(o) + '</span></button>').join('');
      return '<div class="q-card" data-qi="' + qi + '"><div class="q-text"><span class="q-n">' + (qi + 1) + '.</span>' + esc(q.question) + '</div><div class="option-list">' + opts + '</div><div class="q-fb" data-fb="' + qi + '"></div></div>';
    }).join('');
    const key = '<details class="acc"><summary>Đáp án nhanh</summary><div class="acc-body"><div class="cheat-key-list">'
      + item.questions.map((q, qi) => '<div class="cheat-key-item"><span class="ck-label">Câu ' + (qi + 1) + '</span><strong>' + esc(q.correctAnswer) + '</strong><span class="ck-sub">' + esc(q.question) + '</span></div>').join('')
      + '</div></div></details>';
    return '<div class="note-card">Nghe đoạn dài và chọn đáp án cho 2 câu. Cô dặn <strong>học key</strong>: có thể quét nhanh câu hỏi + đáp án ở “Đáp án nhanh”.</div>'
      + playerHtml(item.audioUrl, 'Audio · ' + item.title)
      + qs
      + '<details class="acc"><summary>Transcript</summary><div class="acc-body"><div class="vi" style="font-style:normal;white-space:pre-wrap">' + nl2br(item.transcript) + '</div></div></details>'
      + key;
  }
  function wireL4(item) {
    const selected = {};
    function card(qi) { return document.querySelector('.q-card[data-qi="' + qi + '"]'); }
    function fb(qi, html, cls) { const el = card(qi).querySelector('.q-fb'); el.innerHTML = html || ''; el.className = 'q-fb ' + (cls || ''); }
    function correctIdx(q) { return q.options.findIndex(o => o === q.correctAnswer); }
    document.querySelectorAll('.option-btn').forEach(b => b.addEventListener('click', () => {
      const qi = Number(b.dataset.q), oi = Number(b.dataset.oi);
      selected[qi] = oi;
      card(qi).querySelectorAll('.option-btn').forEach(x => x.classList.toggle('sel', x === b));
      card(qi).classList.remove('ok', 'bad', 'attn'); fb(qi, '', ''); clearDock(); buzz(5);
    }));
    document.getElementById('dockCheck').addEventListener('click', () => {
      let correct = 0, firstBad = null;
      item.questions.forEach((q, qi) => {
        const c = card(qi);
        const ci = correctIdx(q);
        const chosen = selected[qi];
        const isRight = chosen === ci;
        c.classList.toggle('ok', isRight); c.classList.toggle('bad', !isRight);
        c.querySelectorAll('.option-btn').forEach((b, oi) => {
          b.classList.remove('sel', 'ok', 'bad', 'reveal');
          if (oi === ci) b.classList.add('ok');
          else if (oi === chosen) b.classList.add('bad');
        });
        if (isRight) { correct++; fb(qi, '✓ Đúng — ' + esc(q.correctAnswer), 'ok'); }
        else { if (!firstBad) firstBad = c; fb(qi, '✗ Đáp án: <strong>' + esc(q.correctAnswer) + '</strong>', 'bad'); }
      });
      if (correct === item.questions.length) { showDock('✓ Đúng ' + item.questions.length + '/' + item.questions.length + ' — xong topic này!', 'ok'); buzz(25); }
      else { showDock('Đúng <strong>' + correct + '/' + item.questions.length + '</strong> — xem đáp án bên dưới và thử lại nhé.', 'bad'); markAttn(firstBad); scrollToEl(firstBad); }
    });
    document.getElementById('dockReveal').addEventListener('click', () => {
      item.questions.forEach((q, qi) => {
        const c = card(qi); const ci = correctIdx(q);
        selected[qi] = ci;
        c.classList.remove('bad', 'attn'); c.classList.add('ok');
        c.querySelectorAll('.option-btn').forEach((b, oi) => {
          b.classList.remove('sel', 'bad', 'ok');
          if (oi === ci) b.classList.add('reveal');
        });
        fb(qi, 'Đáp án: <strong>' + esc(q.correctAnswer) + '</strong>', 'ok');
      });
      showDock('Đã hiện đáp án — bấm Làm lại để tự làm.', 'warn');
    });
    document.getElementById('dockReset').addEventListener('click', () => {
      Object.keys(selected).forEach(k => delete selected[k]);
      item.questions.forEach((_, qi) => {
        const c = card(qi);
        c.classList.remove('ok', 'bad', 'attn');
        c.querySelectorAll('.option-btn').forEach(b => b.classList.remove('sel', 'ok', 'bad', 'reveal'));
        fb(qi, '', '');
      });
      clearDock();
    });
  }

  /* =========================================================
     FLASHCARDS — ÔN NHANH
  ========================================================= */
  function buildDeck() {
    const deck = [];
    DATA.p5.items.forEach(it => {
      deck.push({
        tag: 'P5 · Heading', cls: '', q: 'Thứ tự 7 heading — ' + it.title,
        a: '<ol class="cheat-order">' + it.paragraphs.map(p => '<li><strong>' + esc(p.heading) + '</strong><span class="vi">' + esc(p.heading_vi) + '</span></li>').join('') + '</ol>'
      });
    });
    DATA.l3.items.forEach(it => {
      const t = teacherL3Topic(it.slug);
      if (!t) return;
      deck.push({
        tag: 'P3 · Mẹo cô', cls: 'orange', q: it.title + ' — mẹo cô giáo (nguyên văn Word)?',
        a: '<div class="teacher-quote" style="font-size:12.8px">' + teacherL3LinesHtml(t) + '</div>'
          + (t.group === 'female' ? '<div class="teacher-rule">' + esc((CONTENT.teacherListeningP3 || {}).femaleIntro || '') + '</div>' : '')
      });
    });
    const tl3 = CONTENT.teacherListeningP3 || {};
    if (tl3.intro) {
      deck.push({
        tag: 'P3 · Luật cô', cls: 'orange', q: 'Mẹo cô Listening Q15 — quy luật đổi M/W và mã 0/1/2?',
        a: '<div class="teacher-quote" style="font-size:12.8px">' + esc(tl3.intro) + '</div><div class="teacher-rule">' + (tl3.legend || []).map(esc).join(' · ') + '</div>'
      });
    }
    DATA.l2.items.forEach(it => {
      deck.push({
        tag: 'L2 · Đáp án nhanh', cls: 'orange', q: it.title + ' — 4 người nói chọn gì?',
        a: '<div class="cheat-key-list">' + it.speakers.map(sp => '<div class="cheat-key-item"><span class="ck-label">' + esc(sp.label) + '</span><strong>' + String.fromCharCode(65 + sp.answerIndex) + '. ' + esc(sp.correctText) + '</strong></div>').join('') + '</div>'
      });
    });
    DATA.r4.items.forEach(it => {
      const title = it.title + (it.variant ? ' (' + it.variant + ')' : '');
      deck.push({
        tag: 'P4 · Cặp đáp án', cls: 'green', q: title + ' — 3 cặp + 1 lẻ?',
        a: '<p style="margin:0 0 7px;font-size:12.3px;color:var(--muted)">' + esc(r4PairsText(it)) + '</p>'
          + '<div class="cheat-key-list">' + it.questions.map((q, i) => '<div class="cheat-key-item">Câu ' + (i + 1) + ': <strong>' + esc(q.answerName) + '</strong></div>').join('') + '</div>'
      });
    });
    Object.keys(CONTENT.teacherP5 || {}).forEach(function (title) {
      const t = CONTENT.teacherP5[title];
      deck.push({
        tag: 'P5 · Từ khóa cô', cls: '', q: 'Từ khóa cô giáo — ' + (t.label || title),
        a: '<ol class="cheat-order teacher-order">' + t.keywords.map(function (k, i) {
          return '<li><strong>' + esc(k) + '</strong><span class="vi">' + esc((t.vi || [])[i] || '') + '</span></li>';
        }).join('') + '</ol>'
      });
    });
    deck.push({ tag: 'Writing · Solution', cls: 'green', q: '1 solution Q4.2 viết theo công thức nào?', a: '<strong>Hành động</strong> (We could + V) → <strong>Chi tiết</strong> (Specifically, who / what / how) → <strong>Lợi ích</strong> (This would ...).' });
    deck.push({ tag: 'Writing · 3 solution cô', cls: 'green', q: '3 solution kinh điển cô cho Q4.2?', a: '1) Organize a meeting / show. 2) Invite a famous person to give a presentation. 3) Post on social media.' });
    deck.push({ tag: 'Writing · Email', cls: 'green', q: 'Mở đầu & kết thúc email Q4.2?', a: 'Dear ...,<br>My full name is ... and I am a member of the ... Club.<br>...<br>Thank you for considering my suggestions. I look forward to your response.<br>Best regards,<br>[Foreign name — no period]' });
    deck.push({ tag: 'Speaking · Câu thần chú', cls: 'orange', q: 'Speaking: câu thần chú khi bí ý?', a: esc(CONTENT.speaking && CONTENT.speaking.magic ? CONTENT.speaking.magic : '') });
    deck.push({ tag: 'Speaking · Mở đầu P4', cls: 'orange', q: 'Câu mở đầu vạn năng cho Speaking?', a: esc(CONTENT.speaking && CONTENT.speaking.opener ? CONTENT.speaking.opener : '') });
    deck.push({ tag: 'P1 · Mẹo cô', cls: 'orange', q: 'Gặp từ “theatre” trong câu hỏi thì chọn gì?', a: 'Chọn đáp án có <strong>theatre</strong>.' });
    deck.push({ tag: 'P1 · Mẹo cô', cls: 'orange', q: 'Giờ hẹn hay gặp trong Listening P1?', a: '<strong>5:30</strong> · <strong>6:30</strong> · <strong>7:30 pm</strong>' });
    return randShuffle(deck);
  }
  function viewCards() {
    if (!flash.deck) { flash.deck = buildDeck(); flash.idx = 0; flash.revealed = false; flash.remembered = 0; }
    const deck = flash.deck;
    let content = '';
    if (flash.idx >= deck.length) {
      content = '<div class="flash-card"><div class="flash-empty"><div class="big">🎉</div><strong style="font-size:18px;color:var(--text)">Hết thẻ rồi!</strong><br>Bạn đã nhớ ' + flash.remembered + '/' + deck.length + ' thẻ trong lượt này.</div></div>'
        + '<div class="flash-actions two"><button class="btn ghost" id="flashRestart" type="button">↻ Làm lại</button><button class="btn orange" id="flashNew" type="button">🔀 Xáo trộn mới</button></div>';
    } else {
      const card = deck[flash.idx];
      const pct = Math.round(flash.idx / deck.length * 100);
      content = '<div class="flash-meta"><span>Thẻ ' + (flash.idx + 1) + ' / ' + deck.length + '</span><span>Đã nhớ ' + flash.remembered + '</span><button class="mini-btn" id="flashShuffle" type="button">🔀 Xáo trộn</button></div>'
        + '<div class="flash-track"><i style="width:' + pct + '%"></i></div>'
        + '<div class="flash-card"><span class="flash-tag ' + (card.cls || '') + '">' + esc(card.tag) + '</span><div class="flash-q">' + esc(card.q) + '</div><div class="flash-a' + (flash.revealed ? ' show' : '') + '" id="flashA">' + card.a + '</div></div>'
        + (flash.revealed
          ? '<div class="flash-actions two"><button class="btn ghost" id="flashNo" type="button">Chưa nhớ</button><button class="btn primary" id="flashYes" type="button">Đã nhớ ✓</button></div>'
          : '<div class="flash-actions"><button class="btn orange" id="flashShow" type="button">Hiện đáp án</button></div>')
        + '<p class="flash-hint">Tự hỏi trong đầu câu trả lời trước khi bấm hiện đáp án.</p>';
    }
    return topbar({ kicker: 'Ôn nhanh', title: 'Thẻ ghi nhớ thần tốc', orange: false })
      + '<div class="tab-head" style="padding-top:8px"><p>Trộn thẻ từ mọi phần: heading P5, mã P3, đáp án nhanh L2, cặp P4, mẹo P1. Không cần gõ gì — chỉ bấm.</p></div>'
      + '<div class="flash-wrap">' + content + '</div>';
  }
  function wireCards() {
    const show = document.getElementById('flashShow');
    if (show) show.addEventListener('click', () => { flash.revealed = true; render(); });
    const no = document.getElementById('flashNo');
    if (no) no.addEventListener('click', () => { flash.idx++; flash.revealed = false; render(); });
    const yes = document.getElementById('flashYes');
    if (yes) yes.addEventListener('click', () => { flash.remembered++; flash.idx++; flash.revealed = false; buzz(12); render(); });
    const sh = document.getElementById('flashShuffle');
    if (sh) sh.addEventListener('click', () => { flash.deck = randShuffle(flash.deck); flash.idx = 0; flash.revealed = false; flash.remembered = 0; render(); toast('Đã xáo trộn bộ thẻ'); });
    const rs = document.getElementById('flashRestart');
    if (rs) rs.addEventListener('click', () => { flash.deck = randShuffle(buildDeck()); flash.idx = 0; flash.revealed = false; flash.remembered = 0; render(); });
    const nw = document.getElementById('flashNew');
    if (nw) nw.addEventListener('click', () => { flash.deck = buildDeck(); flash.idx = 0; flash.revealed = false; flash.remembered = 0; render(); });
  }

  /* =========================================================
     CHEAT SHEET
     ========================================================= */
  function viewCheat() {
    const teacherP5 = CONTENT.teacherP5 || {};
    const webOrder = function (it) {
      return '<ol class="cheat-order">' + it.paragraphs.map(function (p) {
        return '<li><strong>' + esc(p.heading) + '</strong><span class="vi">' + esc(p.heading_vi) + '</span></li>';
      }).join('') + '</ol>';
    };
    const p5 = DATA.p5.items.map(function (it) {
      const t = teacherP5[it.title];
      if (t) {
        return '<details class="cheat-topic teacher-p5"><summary><span class="teacher-tag co">CÔ GIÁO</span><span class="ct-title">' + esc(t.label || it.title) + '</span></summary><div class="ct-body">'
          + '<div class="note-card warn" style="margin:0 0 8px;padding:8px 10px;font-size:11.5px">Học <strong>7 từ khóa cô theo đúng thứ tự</strong>. Đề thi thật có 8 heading (thêm 1 heading nhiễu) — gặp heading lạ thì loại.</div>'
          + '<ol class="cheat-order teacher-order">' + t.keywords.map(function (k, i) {
            return '<li><strong>' + esc(k) + '</strong><span class="vi">' + esc((t.vi || [])[i] || '') + '</span></li>';
          }).join('') + '</ol>'
          + '<details class="mini-acc"><summary>Heading web đầy đủ + tiếng Việt</summary><div class="ma-body">' + webOrder(it) + '</div></details>'
          + '</div></details>';
      }
      return '<details class="cheat-topic teacher-p5"><summary><span class="teacher-tag web">WEB</span><span class="ct-title">' + esc(it.title) + '</span></summary><div class="ct-body">'
        + '<div class="note-card" style="margin:0 0 8px;padding:8px 10px;font-size:11.5px">Cô chưa ghi thứ tự trong file — học 7 heading web dưới đây (đề thật vẫn có thêm 1 heading nhiễu).</div>'
        + webOrder(it) + '</div></details>';
    }).join('');
    const t3 = CONTENT.teacherListeningP3 || {};
    const p3line = function (t) { return '<div class="teacher-cheat-line">' + (t.lines || []).map(esc).join('<br>') + '</div>'; };
    const p3 = '<details class="cheat-topic teacher-p5"><summary><span class="teacher-tag co">CÔ GIÁO</span><span class="ct-title">Mẹo cô Q15 — nguyên văn Word (17 topic)</span></summary><div class="ct-body">'
      + '<div class="note-card warn" style="margin:0 0 8px;padding:8px 10px;font-size:11.5px">' + esc(t3.intro || '') + '<br><strong>Mã cô:</strong> ' + (t3.legend || []).map(esc).join(' · ') + '</div>'
      + (t3.maleTopics || []).map(p3line).join('')
      + '<div class="group-label" style="margin:8px 0 4px">' + esc(t3.femaleIntro || '') + '</div>'
      + (t3.femaleTopics || []).map(p3line).join('')
      + '<div class="tc-tags" style="margin-top:8px"><a class="tc-tag warn" href="#/l3/meo-co-giao" style="text-decoration:none">Mở trang mẹo cô P3 →</a></div>'
      + '</div></details>';
    const l2 = DATA.l2.items.map(function (it) {
      return '<details class="cheat-topic"><summary>' + esc(it.title) + '</summary><div class="ct-body"><div class="cheat-key-list">'
        + it.speakers.map(function (sp) { return '<div class="cheat-key-item"><span class="ck-label">' + esc(sp.label) + '</span><strong>' + String.fromCharCode(65 + sp.answerIndex) + '. ' + esc(sp.correctText) + '</strong></div>'; }).join('')
        + '</div></div></details>';
    }).join('');
    const r4 = DATA.r4.items.map(function (it) {
      return '<details class="cheat-topic"><summary>' + esc(it.title) + (it.variant ? ' · ' + esc(it.variant) : '') + '</summary><div class="ct-body"><p style="margin:0 0 7px;font-size:12.3px;color:var(--muted)">' + esc(r4PairsText(it)) + '</p><div class="cheat-key-list">'
        + it.questions.map(function (q, i) { return '<div class="cheat-key-item">Câu ' + (i + 1) + ': <strong>' + esc(q.answerName) + '</strong><span class="ck-sub">' + esc(q.text) + '</span></div>'; }).join('') + '</div></div></details>';
    }).join('');
    const p2 = DATA.r23.items.map(function (it) {
      return '<details class="cheat-topic"><summary>' + esc(it.title) + '</summary><div class="ct-body"><div class="cheat-key-item"><span class="ck-label">Câu 0</span><strong>' + esc(it.fixed) + '</strong></div><div class="cheat-key-list" style="margin-top:6px">'
        + it.sentences.map(function (s, i) { return '<div class="cheat-key-item"><strong>' + (i + 1) + '. ' + esc(s) + '</strong></div>'; }).join('') + '</div></div></details>';
    }).join('');
    const emailCheat = '<div class="card"><p class="lead-note" style="margin:0 0 6px"><strong>Q4.2 = 3 đoạn solution</strong> · mỗi đoạn 2–3 câu: <span class="slot">Hành động</span> → <span class="slot">Chi tiết</span> → <span class="slot">Lợi ích</span>.</p>'
      + '<ul class="rule-list"><li><strong>Tích cực:</strong> It’s a great idea → happy / excited.</li><li><strong>Tiêu cực:</strong> It’s an important issue → worried / upset.</li><li><strong>3 solution cô:</strong> organize meeting/show → invite famous person → post on social media.</li><li><strong>Kết:</strong> Best regards, + tên nước ngoài (không chấm sau tên).</li></ul>'
      + '<div class="tc-tags" style="margin-top:9px"><a class="tc-tag green" href="#/writing/solutions" style="text-decoration:none">🧩 76 mẫu solution</a><a class="tc-tag blue" href="#/writing/email" style="text-decoration:none">✉️ Khung email</a><a class="tc-tag orange" href="#/speaking/frames" style="text-decoration:none">🎤 Khung Speaking</a></div></div>';
    return topbar({ kicker: 'Cheat sheet', title: 'Tóm tắt trước giờ thi' })
      + '<div class="tab-head" style="padding-top:8px"><p>Chỉ nội dung tinh túy cô giao + web mẹ — mở nhanh phần cần nhớ. Bấm từng dòng để xem.</p></div>'
      + '<div class="cheat-list">'
      + '<div class="home-quick-row" style="padding:0"><a class="quick-link hot" href="#/writing/solutions"><span class="ql-ico">🧩</span><span>76 mẫu solution<span class="ql-sub">Email Q4.2</span></span></a><a class="quick-link" href="#/speaking/frames"><span class="ql-ico">🎤</span><span>Khung Speaking<span class="ql-sub">P2 · P3 · P4</span></span></a></div>'
      + '<div class="note-card warn"><strong>Mẹo phòng thi:</strong> P5 gặp heading lạ → loại (đề thật có 8 heading, web chỉ 7). P4 Reading: 3 cặp + 1 câu lẻ. P1 Listening: “theatre” → chọn; giờ hẹn 5:30 / 6:30 / 7:30. Reading P2: nhớ từ khóa nối câu. P3 Listening: học mẹo cô Q15 nguyên văn Word (Bố Win bừa bộn...).</div>'
      + '<div class="group-label">Reading P5 · Bản cô giáo (từ khóa) + web</div>' + p5
      + '<div class="group-label">Writing · Cheat email 3 dòng</div>' + emailCheat
      + '<div class="group-label">Listening P3 · Mẹo cô giáo Q15 (Word)</div>' + p3
      + '<div class="group-label">Listening P2 · 8 topic cô giao</div>' + l2
      + '<div class="group-label">Reading P4 · cặp đáp án</div>' + r4
      + '<div class="group-label">Reading P2+3 · 12 topic cô giao</div>' + p2
      + '</div><div style="height:18px"></div>';
  }
  function wireCheat() {}

  /* =========================================================
     PROGRESS
     ========================================================= */
  function viewProgress() {
    const tot = totalStats();
    const pct = tot.total ? Math.round(tot.done / tot.total * 100) : 0;
    const rows = PROG_SECTIONS.map(sec => {
      const s = SECTIONS[sec]; const st = sectionStats(sec); const p = st.total ? Math.round(st.done / st.total * 100) : 0;
      return '<div class="prog-row"><div class="prog-row-top"><span>' + esc(s.name) + ' <span style="color:var(--muted);font-weight:500">· ' + esc(s.sub) + '</span></span><span class="cnt">' + st.done + '/' + st.total + '</span></div><div class="track"><i style="width:' + p + '%"></i></div></div>';
    }).join('');
    return topbar({ kicker: 'Tiến độ', title: 'Hành trình của bạn' })
      + '<div class="prog-hero"><div class="big-num">' + pct + '<span>%</span></div><div class="big-sub">Đã master <strong style="color:var(--text)">' + tot.done + '</strong> / ' + tot.total + ' topic cô giao</div><div class="track"><i style="width:' + pct + '%"></i></div></div>'
      + '<div class="prog-section">' + rows + '</div>'
      + '<div class="setting-card"><h3>📲 Cài lên màn hình chính (Android)</h3>'
      + (isStandalone() ? '<p>✅ Bạn đang dùng bản cài (standalone) — mở như app thật, có icon riêng.</p>'
        : '<p>Mở <strong>Chrome</strong> → menu <strong>⋮</strong> → <strong>Thêm vào màn hình chính</strong> / <strong>Cài đặt ứng dụng</strong>. Hoặc bấm nút bên dưới nếu Chrome hỗ trợ.</p>'
        + '<div class="setting-row"><button class="btn primary" data-install type="button">⬇ Cài ứng dụng</button></div>')
      + '<ol class="install-steps"><li>Mở bằng Chrome trên điện thoại (đúng link Vercel).</li><li>Menu <strong>⋮</strong> → <strong>Cài đặt ứng dụng</strong> (hoặc Thêm vào màn hình chính).</li><li>Mở từ icon <strong>Aptis B2</strong> — chữ &amp; đáp án lưu offline; audio cần mạng.</li></ol></div>'
      + '<div class="setting-card"><h3>🎨 Giao diện &amp; dữ liệu</h3><div class="setting-row"><button class="btn ghost" id="themeBtn" type="button">' + (state.theme === 'light' ? '☀️ Đang dùng giao diện Sáng' : '🌙 Đang dùng giao diện Tối (AMOLED)') + '</button><button class="btn danger" id="resetBtn" type="button">Xóa tiến độ</button></div><p>Tiến độ lưu trong Chrome trên máy này (localStorage). Audio và nguồn dữ liệu từ aptis.betheo.id.vn — bản mobile chỉ giữ đúng topic cô giao.</p></div>'
      + '<div style="height:18px"></div>';
  }
  function wireProgress() {
    wireInstallButtons();
    const themeBtn = document.getElementById('themeBtn');
    if (themeBtn) themeBtn.addEventListener('click', () => {
      state.theme = state.theme === 'light' ? 'dark' : 'light';
      saveState(); applyTheme(); render(); toast('Đã đổi giao diện');
    });
    const resetBtn = document.getElementById('resetBtn');
    if (resetBtn) resetBtn.addEventListener('click', () => {
      if (!resetArmed) {
        resetArmed = true;
        resetBtn.textContent = 'Bấm lần nữa để xóa hết';
        clearTimeout(resetTimer);
        resetTimer = setTimeout(() => { resetArmed = false; resetBtn.textContent = 'Xóa tiến độ'; }, 3000);
        return;
      }
      resetArmed = false; clearTimeout(resetTimer);
      state.done = {}; state.last = null; saveState();
      toast('Đã xóa tiến độ'); render();
    });
  }

  /* =========================================================
     SPEAKING + WRITING (v3) — curated từ Word cô + web mẹ
  ========================================================= */
  const SWDATA = window.APTIS_SW || { writingSets: [], writingPart1Bank: [], speakingPart1: [], speakingP4: [], speakingP4Combined: [], speakingP2: [], speakingP3: [] };
  const CONTENT = window.APTIS_CONTENT_SW || { teacherP5: {}, writingRules: [], reactionBank: {}, emailFrames: {}, wordSolutionCombos: [], solutionFormula: {}, solutionGroups: [], speaking: {}, writingPart23: {} };
  const TL3 = CONTENT.teacherListeningP3 || { maleTopics: [], femaleTopics: [], legend: [] };

  function teacherL3Topic(slug) {
    const m = TL3.maleTopics || [], f = TL3.femaleTopics || [];
    for (let i = 0; i < m.length; i++) if ((m[i].slugs || []).indexOf(slug) >= 0) return { group: 'male', lines: m[i].lines || [] };
    for (let i = 0; i < f.length; i++) if ((f[i].slugs || []).indexOf(slug) >= 0) return { group: 'female', lines: f[i].lines || [] };
    return null;
  }
  function teacherL3LinesHtml(t) {
    return (t && t.lines || []).map(function (l) { return '<div>' + esc(l) + '</div>'; }).join('');
  }
  function teacherL3TopicCard(t) {
    const links = (t.slugs || []).map(function (slug) { return '<a class="tc-tag" href="#/l3/' + esc(slug) + '" style="text-decoration:none">Luyện topic →</a>'; }).join('');
    return '<div class="teacher-topic"><div class="teacher-quote">' + teacherL3LinesHtml(t) + '</div>'
      + (links ? '<div class="tc-tags" style="margin-top:7px">' + links + '</div>' : '') + '</div>';
  }

  function hlSlots(s) {
    return esc(s).replace(/\[[^\]]+\]/g, function (m) { return '<span class="slot">' + m + '</span>'; });
  }
  function keywordPills(text) {
    return String(text || '').split('·').map(function (s) { return s.trim(); }).filter(Boolean)
      .map(function (k) { return '<span class="kw">' + esc(k) + '</span>'; }).join('');
  }
  function swMenuCard(href, icon, title, sub, hot, cls) {
    return '<a class="sw-menu-card ' + (cls || '') + (hot ? ' hot' : '') + '" href="' + href + '">'
      + '<span class="sw-menu-ico">' + icon + '</span>'
      + '<div class="sw-menu-main"><div class="sw-menu-title">' + esc(title) + (hot ? ' <span class="hot-badge">HOT</span>' : '') + '</div><div class="sw-menu-sub">' + esc(sub) + '</div></div>'
      + '<span class="sw-menu-arrow">›</span></a>';
  }
  function listCardHtml(href, icon, title, sub, tags) {
    return '<a class="topic-card" href="' + href + '">'
      + '<span class="tc-num" style="font-size:15px">' + icon + '</span>'
      + '<div class="tc-body"><div class="tc-title">' + esc(title) + '</div>' + (tags ? '<div class="tc-tags">' + tags + '</div>' : '') + (sub ? '<div class="tc-tags"><span class="tc-tag">' + esc(sub) + '</span></div>' : '') + '</div>'
      + '<span class="tc-check" style="border-color:transparent">›</span></a>';
  }
  function isWritingActiveRoute(r) { return r.section === 'writing'; }
  function isSpeakingActiveRoute(r) { return r.section === 'speaking'; }

  /* ---------- WRITING HUB ---------- */
  function viewWritingHub() {
    const rules = (CONTENT.writingRules || []).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('');
    return '<div class="sw-hero"><span class="kicker">Writing · Cấp tốc</span>'
      + '<h1>Viết email ăn điểm</h1>'
      + '<p>Không học vẹt — nắm <strong>form email Part 4</strong>, có sẵn <strong>76 mẫu câu solution</strong> chia 19 nhóm, khung Q4.1/Q4.2, 104 câu Part 1 và 42 đề web kèm bài mẫu.</p></div>'
      + '<div class="wrap-pad"><div class="card"><h3 class="subhead">⚡ Thứ tự làm bài</h3><div class="template-box"><div class="tl"><b>Part 1</b> → <b>Part 4</b> → <b>Part 2/3</b> — làm Part 4 khi còn tỉnh nhất.</div></div><ul class="rule-list" style="margin-top:9px">' + rules + '</ul></div></div>'
      + '<div class="sw-menu">'
      + swMenuCard('#/writing/solutions', '🧩', 'Cách viết Solution — 76 mẫu câu', '19 nhóm ý tưởng: sự kiện, khách mời, social media, tài trợ, lịch linh hoạt, feedback…', true, '')
      + swMenuCard('#/writing/email', '✉️', 'Khung email Q4.1 + Q4.2', 'Câu mở đầu tích cực/tiêu cực, câu nối, 3 combo solution kinh điển', false, '')
      + swMenuCard('#/writing/part23', '💬', 'Part 2 & Part 3 — mẫu câu', 'Short text 20–30 từ và chat 3 câu 30–40 từ', false, '')
      + swMenuCard('#/writing/part1', '1️⃣', 'Part 1 — 104 câu hỏi + trả lời', 'Câu hỏi cá nhân hay gặp trên web, trả lời mẫu ngắn gọn', false, '')
      + swMenuCard('#/writing/sets', '📚', '42 đề Writing web + bài mẫu', 'Đủ 4 part theo từng club: câu hỏi, đề bài, email mẫu Q4.1 & Q4.2', false, '')
      + '</div><div style="height:18px"></div>';
  }

  /* ---------- WRITING EMAIL FRAMES ---------- */
  function reactionCard(title, icon, list, cls) {
    return '<div class="card"><h3 class="subhead">' + icon + ' ' + esc(title) + '</h3><ul class="rule-list">'
      + (list || []).map(function (x) { return '<li>' + hlSlots(x) + '</li>'; }).join('') + '</ul></div>';
  }
  function frameCard(frame, accent) {
    return '<div class="card"><h3 class="subhead">' + esc(frame.title) + '</h3><div class="frame-box">'
      + (frame.lines || []).map(function (ln, i) { return '<div class="frame-line' + ((ln === '' || i === 1 && frame.title.indexOf('Formal') >= 0) ? ' gap' : '') + '">' + hlSlots(ln) + '</div>'; }).join('')
      + '</div><p class="lead-note" style="margin:8px 0 0">' + esc(frame.note || '') + '</p></div>';
  }
  function viewWritingEmail() {
    const rb = CONTENT.reactionBank || {};
    const frames = CONTENT.emailFrames || {};
    const combos = (CONTENT.wordSolutionCombos || []).map(function (c) {
      return '<div class="combo-card"><h4>' + esc(c.title) + '</h4><ol>' + (c.ideas || []).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ol><div class="combo-sample">' + hlSlots(c.sample) + '</div></div>';
    }).join('');
    return topbar({ back: '#/writing', kicker: 'Writing · Email', title: 'Khung email & mẫu câu' })
      + '<div class="wrap-pad">'
      + '<div class="note-card warn"><strong>Nhớ nhanh:</strong> Q4.1 informal ~50 từ (viết cho bạn); Q4.2 formal 120–150 từ (viết cho chủ tịch CLB). Đề tích cực → <strong>great idea / happy / excited</strong>; đề tiêu cực → <strong>important issue / worried / upset</strong>. Kết thúc bằng tên, <strong>không chấm</strong> sau tên.</div>'
      + (frames.informal ? frameCard(frames.informal) : '')
      + (frames.formal ? frameCard(frames.formal) : '')
      + reactionCard('Câu mở đầu — đề TÍCH CỰC', '😊', rb.positive)
      + reactionCard('Câu mở đầu — đề TIÊU CỰC', '😟', rb.negative)
      + reactionCard('Câu gợi ý solution', '💡', rb.suggest)
      + reactionCard('Từ nối đoạn solution', '🔗', rb.connector)
      + reactionCard('Câu nêu lợi ích / kết quả', '🎯', rb.benefit)
      + '<div class="group-label">3 combo solution kinh điển (Word + web)</div>' + combos
      + '<a class="btn primary wide" href="#/writing/solutions">🧩 Mở 76 mẫu câu Solution theo 19 nhóm →</a>'
      + '<div class="note-card warn"><strong>Checklist trước khi nộp:</strong> đủ số từ chưa? · đúng thì/ngôi? · có 3 solution rõ ràng? · tên nước ngoài? · không có dấu chấm sau tên? · đã kiểm tra chính tả?</div>'
      + '</div><div style="height:18px"></div>';
  }

  /* ---------- WRITING SOLUTION BANK ---------- */
  function viewWritingSolutions() {
    const f = CONTENT.solutionFormula || {};
    const formula = '<div class="card"><h3 class="subhead">🧩 ' + esc(f.title || 'Công thức viết solution') + '</h3>'
      + '<ol class="step-list">' + (f.steps || []).map(function (x) { return '<li>' + hlSlots(x) + '</li>'; }).join('') + '</ol>'
      + (f.example ? '<div class="sample-answer"><span class="sa-label">Ví dụ 1 solution</span>' + hlSlots(f.example) + '</div>' : '')
      + (f.combos && f.combos.length ? '<div class="tc-tags" style="margin-top:9px">' + f.combos.map(function (x) { return '<span class="tc-tag">' + esc(x) + '</span>'; }).join('') + '</div>' : '')
      + '</div>';
    const groups = (CONTENT.solutionGroups || []).map(function (g) {
      const pats = (g.patterns || []).map(function (p) {
        return '<div class="sol-pattern" data-text="' + esc((p[0] + ' ' + (p[1] || '')).toLowerCase()) + '"><div class="sol-en">' + hlSlots(p[0]) + '</div><div class="sol-vi">' + esc(p[1] || '') + '</div></div>';
      }).join('');
      return '<details class="sol-group" data-title="' + esc((g.title + ' ' + (g.vi || '')).toLowerCase()) + '" data-id="' + esc(g.id) + '"><summary><span style="font-size:17px">' + esc(g.icon || '💡') + '</span> ' + esc(g.title) + ' <span style="color:var(--muted);font-weight:600;font-size:11px">(' + (g.patterns || []).length + ')</span></summary>'
        + '<div class="sg-body"><div class="sg-vi">' + esc(g.vi || '') + '</div>' + pats + '</div></details>';
    }).join('');
    return topbar({ back: '#/writing', kicker: 'Writing · Solution', title: '76 mẫu câu Solution' })
      + '<div class="tab-head" style="padding-top:8px"><p>Chọn 3 solution khác nhóm nhau cho Q4.2. Mỗi solution viết 2–3 câu theo công thức: <strong>Hành động → Chi tiết → Lợi ích</strong>.</p></div>'
      + '<div class="wrap-pad">' + formula + '</div>'
      + '<div class="sol-search" style="margin-top:10px"><div class="search-box"><input id="solSearch" type="search" placeholder="Tìm nhanh: social, budget, workshop, older people..." autocomplete="off"></div></div>'
      + '<div class="wrap-pad" id="solGroups">' + groups + '</div>'
      + '<div class="wrap-pad"><a class="btn ghost wide" href="#/writing/email">← Khung email & combo 3 solution</a></div><div style="height:18px"></div>';
  }
  function wireWritingSolutions() {
    const input = document.getElementById('solSearch');
    const groups = Array.prototype.slice.call(document.querySelectorAll('.sol-group'));
    if (!input || !groups.length) return;
    function apply() {
      const q = norm(input.value.trim());
      groups.forEach(function (g) {
        let matched = 0;
        const titleMatch = q && (g.dataset.title || '').includes(q);
        g.querySelectorAll('.sol-pattern').forEach(function (p) {
          const show = !q || titleMatch || (p.dataset.text || '').includes(q);
          p.style.display = show ? '' : 'none';
          if (show) matched++;
        });
        g.style.display = matched ? '' : 'none';
        if (q && matched) g.open = true;
        if (!q) g.open = false;
      });
    }
    input.addEventListener('input', apply);
  }

  /* ---------- WRITING PART 1 BANK ---------- */
  function part1BankHtml(q) {
    const query = norm(q || '');
    const list = (SWDATA.writingPart1Bank || []).filter(function (it) {
      return !query || norm(it.q + ' ' + it.a).includes(query);
    });
    if (!list.length) return '<div class="note-card">Không tìm thấy câu hỏi phù hợp.</div>';
    return list.map(function (x, i) {
      return '<div class="qa-card"><div class="qa-q">' + esc(x.q) + '</div><div class="qa-a"><strong style="color:var(--ok)">Mẫu:</strong> ' + esc(x.a) + '</div><div class="qa-meta">Xuất hiện trong ' + x.n + '/42 đề web' + (x.n >= 4 ? ' · rất hay gặp' : '') + '</div></div>';
    }).join('');
  }
  function viewWritingPart1() {
    return topbar({ back: '#/writing', kicker: 'Writing · Part 1', title: '104 câu hỏi Part 1' })
      + '<div class="tab-head" style="padding-top:8px"><p>Part 1 chỉ cần trả lời <strong>ngắn, thẳng câu hỏi</strong>. Công thức: <strong>1 câu trả lời trực tiếp + 1 lý do / ví dụ</strong>. Có thể học câu hỏi hay gặp (số lần xuất hiện trên web) để phản xạ nhanh.</p></div>'
      + '<div class="sol-search" style="margin-top:10px"><div class="search-box"><input id="wp1Search" type="search" placeholder="Tìm câu hỏi: weather, favorite, weekend..." autocomplete="off"></div></div>'
      + '<div class="wrap-pad"><div class="qa-list" id="wp1List">' + part1BankHtml('') + '</div></div><div style="height:18px"></div>';
  }
  function wireWritingPart1() {
    const input = document.getElementById('wp1Search');
    const list = document.getElementById('wp1List');
    if (!input || !list) return;
    input.addEventListener('input', function () { list.innerHTML = part1BankHtml(input.value); });
  }

  /* ---------- WRITING PART 2/3 ---------- */
  function viewWritingPart23() {
    const p23 = CONTENT.writingPart23 || {};
    function block(p, colorCls) {
      return '<div class="card"><h3 class="subhead">' + esc(p.title || '') + '</h3>'
        + '<ol class="step-list">' + (p.steps || []).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ol>'
        + (p.frame ? '<div class="sample-answer" style="margin-top:9px"><span class="sa-label">Khung câu</span>' + hlSlots(p.frame) + '</div>' : '')
        + (p.phrases ? '<div class="tc-tags" style="margin-top:9px">' + p.phrases.map(function (x) { return '<span class="tc-tag blue">' + esc(x) + '</span>'; }).join('') + '</div>' : '')
        + (p.examples || []).map(function (ex) {
          return '<div style="margin-top:10px"><div class="prompt-box"><span class="pb-label">Đề mẫu</span>' + esc(ex.q) + '</div><div class="sample-answer"><span class="sa-label">Bài mẫu web</span>' + esc(ex.a) + '</div></div>';
        }).join('') + '</div>';
    }
    return topbar({ back: '#/writing', kicker: 'Writing · Part 2 & 3', title: 'Part 2 & 3 — mẫu câu' })
      + '<div class="wrap-pad">'
      + '<div class="note-card">Web mẹ ghi rõ: <strong>Part 2 — Short text response (20–30 từ)</strong>; <strong>Part 3 — Social Club Chat (3 câu · 30–40 từ/câu)</strong>. Làm nhanh, đủ ý, đúng trọng tâm câu hỏi.</div>'
      + (p23.part2 ? block(p23.part2, 'writing') : '')
      + (p23.part3 ? block(p23.part3, 'writing') : '')
      + '<div class="note-card reading">Muốn xem <strong>42 đề web đầy đủ</strong> (câu hỏi + bài mẫu Part 1–4) → <a class="inline-link" href="#/writing/sets">mở thư viện 42 đề Writing</a>.</div>'
      + '</div><div style="height:18px"></div>';
  }

  /* ---------- WRITING SETS LIBRARY ---------- */
  function writingSetCard(x) {
    return '<a class="topic-card" href="#/writing/set/' + esc(x.id) + '">'
      + '<span class="tc-num" style="font-size:16px">' + esc(x.icon || '✍️') + '</span>'
      + '<div class="tc-body"><div class="tc-title">' + esc(x.club) + '</div><div class="tc-tags"><span class="tc-tag blue">' + esc(x.keyId) + '</span><span class="tc-tag">Part 1 · 2 · 3 · 4</span><span class="tc-tag green">email mẫu Q4.1 + Q4.2</span></div></div>'
      + '<span class="tc-check" style="border-color:transparent">›</span></a>';
  }
  function writingSetListHtml(q) {
    const query = norm(q || '');
    const list = (SWDATA.writingSets || []).filter(function (x) { return !query || norm(x.club + ' ' + x.keyId).includes(query); });
    if (!list.length) return '<div class="note-card">Không tìm thấy đề phù hợp.</div>';
    return list.map(writingSetCard).join('');
  }
  function viewWritingSets() {
    return topbar({ back: '#/writing', kicker: 'Writing · 42 đề web', title: 'Thư viện 42 đề Writing' })
      + '<div class="tab-head" style="padding-top:8px"><p>Đủ 4 part theo từng club: Part 1 (5 câu), Part 2 (1 câu), Part 3 (3 câu chat), Part 4 (đề bài + email informal & formal mẫu). Bấm 1 đề để ôn trọn bộ.</p></div>'
      + '<div class="sol-search" style="margin-top:10px"><div class="search-box"><input id="wsSearch" type="search" placeholder="Tìm club: Art, Book, Fitness, Travel..." autocomplete="off"></div></div>'
      + '<div class="wrap-pad"><div class="topic-list" id="wsList">' + writingSetListHtml('') + '</div></div><div style="height:18px"></div>';
  }
  function wireWritingSets() {
    const input = document.getElementById('wsSearch');
    const list = document.getElementById('wsList');
    if (!input || !list) return;
    input.addEventListener('input', function () { list.innerHTML = writingSetListHtml(input.value); });
  }
  function viewWritingSet(id) {
    const x = (SWDATA.writingSets || []).find(function (s) { return s.id === String(id); });
    if (!x) return viewWritingSets();
    const p1 = x.part1.map(function (q, i) {
      return '<div class="qa-card"><div class="qa-q">' + (i + 1) + '. ' + esc(q.q) + '</div><div class="qa-a"><strong style="color:var(--ok)">Mẫu:</strong> ' + esc(q.a) + '</div></div>';
    }).join('');
    const p3 = x.part3.map(function (q, i) {
      return '<div style="margin-top:10px"><div class="prompt-box"><span class="pb-label">Câu ' + (i + 1) + '</span>' + esc(q.q) + '</div><div class="sample-answer"><span class="sa-label">Bài mẫu web</span>' + esc(q.a) + '</div></div>';
    }).join('');
    return topbar({ back: '#/writing/sets', kicker: 'Writing · ' + x.keyId, title: x.club })
      + '<div class="wrap-pad">'
      + '<div class="card"><h3 class="subhead">1️⃣ Part 1 — 5 câu trả lời ngắn</h3><div class="qa-list">' + p1 + '</div></div>'
      + '<div class="card"><h3 class="subhead">2️⃣ Part 2 — Short text (20–30 từ)</h3><div class="prompt-box"><span class="pb-label">Đề bài</span>' + esc(x.part2.q) + '</div><div class="sample-answer"><span class="sa-label">Bài mẫu web</span>' + esc(x.part2.a) + '</div></div>'
      + '<div class="card"><h3 class="subhead">3️⃣ Part 3 — Social Club Chat (3 câu · 30–40 từ/câu)</h3>' + p3 + '</div>'
      + '<div class="card"><h3 class="subhead">4️⃣ Part 4 — Email Writing</h3><div class="prompt-box"><span class="pb-label">Bối cảnh đề</span>' + esc(x.q4main) + '</div>'
      + '<div class="group-label" style="margin-top:8px">Q4.1 — Informal email (~50 từ)</div><div class="prompt-box"><span class="pb-label">Đề bài</span>' + esc(x.q4_1.prompt) + '</div><div class="sample-answer"><span class="sa-label">Email mẫu web</span>' + esc(x.q4_1.sample) + '</div>'
      + '<div class="group-label" style="margin-top:12px">Q4.2 — Formal email (120–150 từ)</div><div class="prompt-box"><span class="pb-label">Đề bài</span>' + esc(x.q4_2.prompt) + '</div><div class="sample-answer"><span class="sa-label">Email mẫu web</span>' + esc(x.q4_2.sample) + '</div>'
      + '<div class="tc-tags" style="margin-top:10px"><a class="tc-tag green" href="#/writing/solutions" style="text-decoration:none">🧩 76 mẫu câu solution</a><a class="tc-tag blue" href="#/writing/email" style="text-decoration:none">✉️ Khung email</a></div></div>'
      + '<a class="btn ghost wide" href="#/writing/sets">← Danh sách 42 đề</a>'
      + '</div><div style="height:18px"></div>';
  }

  /* ---------- SPEAKING HUB ---------- */
  function viewSpeakingHub() {
    const sp = CONTENT.speaking || {};
    const rules = (sp.rules || []).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('');
    return '<div class="sw-hero speaking"><span class="kicker">Speaking · Cấp tốc</span>'
      + '<h1>Nói trôi chảy, đúng khung</h1>'
      + '<p>Ưu tiên <strong>fluency</strong> — học form để ứng biến: Part 2 mô tả tranh, Part 3 so sánh 2 tranh, Part 4 kể trải nghiệm theo khung + câu thần chú. Có thư viện mẫu web.</p></div>'
      + '<div class="wrap-pad"><div class="card"><h3 class="subhead">🎤 Nguyên tắc vàng</h3><ul class="rule-list">' + rules + '</ul></div></div>'
      + '<div class="sw-menu">'
      + swMenuCard('#/speaking/frames', '🧠', 'Khung & câu thần chú Part 2 → 4', 'Template Part 2, Part 3, Part 4 bản đầy đủ + rút gọn, 4 câu cảm xúc, câu thần chú', true, 'speaking')
      + swMenuCard('#/speaking/p4', '📖', 'Part 4 — 58 topic web + 6 đề gộp', 'Prompt 3 câu + bài mẫu cho từng chủ đề trải nghiệm', false, 'speaking')
      + swMenuCard('#/speaking/p2', '🖼️', 'Part 2 — 51 tranh + bài mẫu', 'Ảnh + 3 câu hỏi + khung gợi ý + câu trả lời mẫu web', false, 'speaking')
      + swMenuCard('#/speaking/p3', '⚖️', 'Part 3 — 47 cặp tranh so sánh', 'Hai ảnh + câu hỏi so sánh + bài mẫu web', false, 'speaking')
      + swMenuCard('#/speaking/p1', '💬', 'Part 1 — 28 câu hỏi web', 'Câu hỏi giới thiệu bản thân hay gặp + mẹo trả lời', false, 'speaking')
      + '</div><div style="height:18px"></div>';
  }

  /* ---------- SPEAKING FRAMES ---------- */
  function viewSpeakingFrames() {
    const sp = CONTENT.speaking || {};
    const p2 = sp.p2 || {}, p3 = sp.p3 || {}, p4 = sp.p4 || {};
    const vocab = p2.vocab ? '<div class="vocab-grid">'
      + Object.keys(p2.vocab).map(function (k) {
        const labels = { people: '👥 Người', places: '📍 Địa điểm', actions: '🏃 Hành động', feelings: '😊 Cảm xúc' };
        return '<div class="vocab-col"><h5>' + (labels[k] || k) + '</h5><div class="vocab-pills">' + p2.vocab[k].map(function (w) { return '<span class="vocab-pill">' + esc(w) + '</span>'; }).join('') + '</div></div>';
      }).join('') + '</div>' : '';
    const lines = function (arr, cls) {
      return '<div class="template-lines">' + (arr || []).map(function (x, i) {
        return '<div class="template-line ' + (cls || '') + '"><span class="tl-n">' + (i + 1) + '</span><span>' + hlSlots(x) + '</span></div>';
      }).join('') + '</div>';
    };
    const full = (p4.full || []).map(function (p, i) { return '<p style="margin:0 0 7px;font-size:12.8px;line-height:1.62"><strong style="color:var(--muted)">Đoạn ' + (i + 1) + ':</strong> ' + esc(p) + '</p>'; }).join('');
    const short = (p4.short || []).map(function (p, i) { return '<p style="margin:0 0 7px;font-size:13px;line-height:1.62"><strong style="color:var(--muted)">Đoạn ' + (i + 1) + ':</strong> ' + esc(p) + '</p>'; }).join('');
    return topbar({ back: '#/speaking', kicker: 'Speaking · Khung', title: 'Khung & câu thần chú', orange: true })
      + '<div class="wrap-pad">'
      + '<div class="card"><h3 class="subhead">🗣️ Mở đầu vạn năng</h3><div class="magic-box"><p>' + hlSlots(sp.opener || '') + '</p></div>'
      + '<p class="lead-note" style="margin:8px 0 0">Muốn trả lời Part 1? <a class="inline-link" href="#/speaking/p1">28 câu hỏi web + mẹo →</a></p></div>'

      + '<div class="card"><h3 class="subhead">🖼️ Part 2 — Mô tả 1 tranh</h3><p class="lead-note">' + esc(p2.keywords || '') + '</p>' + lines(p2.template) + vocab + '</div>'

      + '<div class="card"><h3 class="subhead">⚖️ Part 3 — So sánh 2 tranh</h3><p class="lead-note">' + esc(p3.keywords || '') + '</p>' + lines(p3.template)
      + '<div class="tc-tags" style="margin-top:8px">' + (p3.phrases || []).map(function (x) { return '<span class="tc-tag">' + esc(x) + '</span>'; }).join('') + '</div></div>'

      + '<div class="card"><h3 class="subhead">🎤 Part 4 — Kể trải nghiệm (trọng tâm)</h3>'
      + '<div class="magic-box" style="margin-bottom:9px"><h3>Mở đầu</h3><p>' + hlSlots(p4.opener || '') + '</p></div>'
      + '<div class="note-card reading" style="margin-bottom:8px"><strong>Bản rút gọn — khuyên dùng khi thi:</strong> 6 đoạn ngắn, dễ nhớ, đủ ý cho cả 3 câu hỏi.</div>'
      + '<div class="card" style="padding:10px 11px">' + short + '</div>'
      + '<details class="acc" style="margin-top:9px"><summary>Bản đầy đủ (nếu muốn học kỹ hơn)</summary><div class="acc-body">' + full + '</div></details>'
      + '<div class="group-label">4 câu cảm xúc — dùng khi bí</div>'
      + (p4.emotions || []).map(function (x, i) { return '<div class="emotion-card" style="margin-bottom:7px"><span class="em-n">' + (i + 1) + '</span>' + esc(x) + '</div>'; }).join('')
      + '<div class="magic-box"><h3>✨ Câu thần chú (không nghĩ ra gì thì đọc)</h3><p>' + esc(p4.magic || '') + '</p></div>'
      + '<div class="group-label">Khung xương 7 câu</div><div class="template-box">' + (p4.skeleton || []).map(function (x) { return '<div class="tl">' + esc(x) + '</div>'; }).join('') + '</div>'
      + '<p class="lead-note" style="margin:9px 0 0">Vào thi chỉ cần thay <strong>5–7 từ khóa</strong> theo đề. Mục tiêu B1: nói đủ thời gian, trôi chảy, ít lỗi — không cần từ vựng khó.</p>'
      + '<a class="btn orange wide" style="margin-top:10px" href="#/speaking/p4">📖 Luyện 58 topic Part 4 web →</a></div>'
      + '</div><div style="height:18px"></div>';
  }

  /* ---------- SPEAKING PART 1 ---------- */
  function viewSpeakingP1() {
    const rows = (SWDATA.speakingPart1 || []).map(function (x, i) {
      return '<div class="qa-card"><div class="qa-q">' + (i + 1) + '. ' + esc(x.q) + '</div><div class="qa-meta">Xuất hiện ' + x.n + ' lần trong 42 đề web</div></div>';
    }).join('');
    return topbar({ back: '#/speaking', kicker: 'Speaking · Part 1', title: '28 câu hỏi Part 1', orange: true })
      + '<div class="tab-head" style="padding-top:8px"><p>Part 1 là câu hỏi cá nhân. Trả lời <strong>2 câu</strong>: câu 1 trả lời thẳng, câu 2 thêm lý do hoặc ví dụ. Không cần học thuộc — dùng câu mở đầu + từ khóa.</p></div>'
      + '<div class="wrap-pad"><div class="note-card">Ví dụ: <em>“I usually spend my free time reading and listening to music. I like reading because it helps me relax after a long day.”</em></div>'
      + '<div class="qa-list">' + rows + '</div>'
      + '<a class="btn ghost wide" href="#/speaking/frames">← Khung trả lời & câu thần chú</a></div><div style="height:18px"></div>';
  }

  /* ---------- SPEAKING P2 / P3 PICTURES ---------- */
  function speakingPicListHtml(kind, q) {
    const arr = kind === 'p2' ? (SWDATA.speakingP2 || []) : (SWDATA.speakingP3 || []);
    const query = norm(q || '');
    const list = arr.filter(function (x) { return !query || norm(x.title).includes(query); });
    if (!list.length) return '<div class="note-card">Không tìm thấy chủ đề phù hợp.</div>';
    return list.map(function (x, i) {
      const tags = kind === 'p2' ? '<span class="tc-tag orange">1 tranh</span><span class="tc-tag">3 câu · có bài mẫu</span>' : '<span class="tc-tag orange">2 tranh</span><span class="tc-tag">3 câu · có bài mẫu</span>';
      return listCardHtml('#/speaking/' + kind + '/' + x.slug, kind === 'p2' ? '🖼️' : '⚖️', x.title, '', tags);
    }).join('');
  }
  function viewSpeakingPicList(kind) {
    const isP2 = kind === 'p2';
    const arr = isP2 ? (SWDATA.speakingP2 || []) : (SWDATA.speakingP3 || []);
    return topbar({ back: '#/speaking', kicker: 'Speaking · ' + (isP2 ? 'Part 2' : 'Part 3'), title: isP2 ? 'Mô tả 1 tranh' : 'So sánh 2 tranh', orange: true })
      + '<div class="tab-head" style="padding-top:8px"><p>' + (isP2 ? '51 chủ đề mô tả tranh trên web: ảnh + 3 câu hỏi + khung trả lời + bài mẫu.' : '47 cặp tranh so sánh trên web: 2 ảnh + 3 câu hỏi + khung so sánh + bài mẫu.') + ' Tự nói theo khung trước rồi mới mở bài mẫu.</p></div>'
      + '<div class="sol-search" style="margin-top:10px"><div class="search-box"><input id="spPicSearch" type="search" placeholder="Tìm chủ đề: gia đình, văn phòng, biển..." autocomplete="off"></div></div>'
      + '<div class="wrap-pad"><div class="topic-list" id="spPicList">' + speakingPicListHtml(kind, '') + '</div>'
      + '<a class="btn ghost wide" href="#/speaking/frames">← Khung mẫu Part ' + (isP2 ? '2' : '3') + '</a></div><div style="height:18px"></div>';
  }
  function wireSpeakingPicList(kind) {
    const input = document.getElementById('spPicSearch');
    const list = document.getElementById('spPicList');
    if (!input || !list) return;
    input.addEventListener('input', function () { list.innerHTML = speakingPicListHtml(kind, input.value); });
  }
  function viewSpeakingPicDetail(kind, slug) {
    const isP2 = kind === 'p2';
    const arr = isP2 ? (SWDATA.speakingP2 || []) : (SWDATA.speakingP3 || []);
    const x = arr.find(function (it) { return it.slug === slug; });
    if (!x) return viewSpeakingPicList(kind);
    const pics = isP2
      ? '<div class="pic-wrap"><img loading="lazy" src="' + esc(x.img) + '" alt="' + esc(x.title) + '"><div class="pic-topic">' + esc(x.title) + '</div></div>'
      : '<div class="pic-two"><div class="pic-wrap"><img loading="lazy" src="' + esc(x.img1) + '" alt="Tranh 1"></div><div class="pic-wrap"><img loading="lazy" src="' + esc(x.img2) + '" alt="Tranh 2"></div></div><div class="pic-topic">' + esc(x.title) + '</div>';
    const qs = (x.questions || []).map(function (q, i) {
      const kw = q.keywords ? '<div class="keywords">' + keywordPills(q.keywords) + '</div>' : '';
      const guide = q.guide ? '<details class="mini-acc"><summary>Khung trả lời web gợi ý</summary><div class="ma-body">' + esc(q.guide) + '</div></details>' : '';
      const ans = '<details class="mini-acc"><summary>Xem bài mẫu web</summary><div class="ma-body">' + esc(q.answer) + '</div></details>';
      return '<div class="q-block"><div class="qb-q">' + (i + 1) + '. ' + esc(q.q) + '</div>' + (q.vi ? '<div class="qb-vi">' + esc(q.vi) + '</div>' : '') + kw + guide + ans + '</div>';
    }).join('');
    return topbar({ back: '#/speaking/' + kind, kicker: 'Speaking · ' + (isP2 ? 'Part 2' : 'Part 3'), title: x.title, orange: true })
      + '<div class="wrap-pad">' + pics
      + '<div class="note-card">Tự nói theo khung trước (ghi âm bằng điện thoại nếu được), rồi mới mở <strong>Khung gợi ý</strong> và <strong>Bài mẫu web</strong> để so sánh.</div>'
      + qs + '<a class="btn ghost wide" href="#/speaking/' + kind + '">← Danh sách chủ đề</a></div><div style="height:18px"></div>';
  }

  /* ---------- SPEAKING P4 ---------- */
  function speakingP4ListHtml(q) {
    const query = norm(q || '');
    const list = (SWDATA.speakingP4 || []).filter(function (x) { return !query || norm(x.title).includes(query); });
    if (!list.length) return '<div class="note-card">Không tìm thấy chủ đề phù hợp.</div>';
    return list.map(function (x) {
      const tags = '<span class="tc-tag">3 câu hỏi</span><span class="tc-tag orange">bài mẫu web</span>' + (x.combined ? '<span class="tc-tag warn">' + esc(x.combined) + '</span>' : '');
      return listCardHtml('#/speaking/p4/' + x.slug, '🎤', x.title, '', tags);
    }).join('');
  }
  function viewSpeakingP4List() {
    const combined = (SWDATA.speakingP4Combined || []).map(function (x, i) {
      return listCardHtml('#/speaking/p4/combined-' + (i + 1), '🧩', x.title, '', '<span class="tc-tag warn">đề gộp · bài mẫu dài</span>');
    }).join('');
    return topbar({ back: '#/speaking', kicker: 'Speaking · Part 4', title: '58 topic trải nghiệm', orange: true })
      + '<div class="tab-head" style="padding-top:8px"><p>Mỗi topic có 3 câu hỏi Part 4 + bài mẫu web. Dùng chung khung: mở đầu → bối cảnh → khó khăn/cảm xúc → hành động → kết quả → bài học.</p></div>'
      + '<div class="sol-search" style="margin-top:10px"><div class="search-box"><input id="spP4Search" type="search" placeholder="Tìm topic: thành tựu, thử thách, teamwork..." autocomplete="off"></div></div>'
      + '<div class="wrap-pad"><div class="topic-list" id="spP4List">' + speakingP4ListHtml('') + '</div>'
      + '<div class="group-label">6 đề gộp web — bài mẫu dài</div><div class="topic-list">' + combined + '</div>'
      + '<a class="btn ghost wide" href="#/speaking/frames">← Khung Part 4 + câu thần chú</a></div><div style="height:18px"></div>';
  }
  function wireSpeakingP4List() {
    const input = document.getElementById('spP4Search');
    const list = document.getElementById('spP4List');
    if (!input || !list) return;
    input.addEventListener('input', function () { list.innerHTML = speakingP4ListHtml(input.value); });
  }
  function viewSpeakingP4Detail(slug) {
    if (slug.indexOf('combined-') === 0) {
      const idx = Number(slug.split('-')[1]) - 1;
      const x = (SWDATA.speakingP4Combined || [])[idx];
      if (!x) return viewSpeakingP4List();
      return topbar({ back: '#/speaking/p4', kicker: 'Speaking · Đề gộp', title: x.title, orange: true })
        + '<div class="wrap-pad"><div class="note-card reading">Đề gộp = nhiều câu hỏi xoay quanh cùng một câu chuyện. Học cách <strong>tái sử dụng 1 câu chuyện</strong> cho nhiều câu hỏi.</div>'
        + '<div class="card"><h3 class="subhead">Bài mẫu web</h3><div class="sample-answer" style="white-space:pre-wrap">' + esc(x.sample) + '</div></div>'
        + '<a class="btn ghost wide" href="#/speaking/p4">← Danh sách Part 4</a></div><div style="height:18px"></div>';
    }
    const x = (SWDATA.speakingP4 || []).find(function (it) { return it.slug === slug; });
    if (!x) return viewSpeakingP4List();
    const prompts = (x.prompts || []).map(function (p, i) {
      return '<div class="q-block"><div class="qb-q">' + (i + 1) + '. ' + esc(p.prompt) + '</div><div class="qb-vi">Gợi ý nằm ở đoạn ' + esc(String(p.paragraph || (i + 1))) + ' của bài mẫu</div></div>';
    }).join('');
    return topbar({ back: '#/speaking/p4', kicker: 'Speaking · Part 4', title: x.title, orange: true })
      + '<div class="wrap-pad">'
      + '<div class="note-card">Tự trả lời 3 câu hỏi sau trong 1 mạch (đọc cả 3 câu một lần), dùng khung 6 đoạn. Sau đó mới mở bài mẫu.</div>'
      + prompts
      + '<details class="acc" style="margin-top:2px"><summary>Xem bài mẫu web + cách chia đoạn</summary><div class="acc-body"><div class="sample-answer" style="margin:0;white-space:pre-wrap">' + esc(x.sample) + '</div></div></details>'
      + '<a class="btn orange wide" href="#/speaking/frames">🧠 Ôn khung & câu thần chú</a>'
      + '<a class="btn ghost wide" href="#/speaking/p4">← Danh sách 58 topic</a></div><div style="height:18px"></div>';
  }

  /* ---------- wiring for new sections ---------- */
  function wireWriting(r) {
    if (!r) return;
    if (r.slug === 'solutions') wireWritingSolutions();
    else if (r.slug === 'part1') wireWritingPart1();
    else if (r.slug === 'sets') wireWritingSets();
  }
  function wireSpeaking(r) {
    if (!r) return;
    if (r.slug === 'p2') { if (r.sub) {} else wireSpeakingPicList('p2'); }
    else if (r.slug === 'p3') { if (r.sub) {} else wireSpeakingPicList('p3'); }
    else if (r.slug === 'p4') { if (!r.sub) wireSpeakingP4List(); }
  }

  /* ---------------- boot ---------------- */
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    toast('Đã cài Aptis B2 lên màn hình chính 🎉');
    setTimeout(() => { if (parseRoute().section === 'progress' || parseRoute().section === 'home') render(); }, 400);
  });
  window.addEventListener('hashchange', render);
  applyTheme();
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }
  render();
})();
