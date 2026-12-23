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
    l3:  { name: 'Listening P3',  sub: 'Ý kiến M/W/B',        icon: 'P3', color: 'listening', kind: 'listening', desc: 'Đủ 17 topic + Bảng Mẹo Nhớ 2 giọng (đảo M↔W). Audio phát trực tiếp từ web.' },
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
    return { section: parts[0] || 'home', slug: parts[1] || null };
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
    } else if (DATA[r.section]) {
      if (r.section === 'p1') {
        html = viewP1();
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

    document.body.classList.toggle('topic-page', isTopic);
    document.body.classList.toggle('tab-page', !isTopic);
    app.innerHTML = html;
    setNavActive(tab);
    wireInstallButtons();
    if (r.section === 'home') { wireHome(); startCountdown(); }
    else if (r.section === 'cards') wireCards();
    else if (r.section === 'progress') wireProgress();
    else if (r.section === 'cheat') wireCheat();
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
  function playerHtml(src, label) {
    return '<div class="player" data-src="' + esc(src) + '">'
      + '<audio preload="metadata" playsinline src="' + esc(src) + '"></audio>'
      + '<button type="button" class="p-play" aria-label="Phát audio">▶</button>'
      + '<div class="p-mid"><div class="p-top"><span class="p-label">' + esc(label || 'Audio bài nghe') + '</span><span class="p-time">0:00</span></div>'
      + '<input class="p-seek" type="range" min="0" max="100" value="0" step="0.1" aria-label="Tiến độ audio">'
      + '<div class="p-status">Không tải được audio — kiểm tra mạng rồi thử lại.</div></div>'
      + '<button type="button" class="p-speed" aria-label="Tốc độ phát">1×</button>'
      + '<button type="button" class="p-back" aria-label="Lùi 5 giây">↺5</button>'
      + '</div>';
  }
  function wirePlayers(root) {
    const players = Array.prototype.slice.call(root.querySelectorAll('.player'));
    players.forEach(p => {
      if (p.dataset.wired) return;
      p.dataset.wired = '1';
      const audio = p.querySelector('audio');
      const playBtn = p.querySelector('.p-play');
      const timeEl = p.querySelector('.p-time');
      const seek = p.querySelector('.p-seek');
      const speedBtn = p.querySelector('.p-speed');
      const backBtn = p.querySelector('.p-back');
      const status = p.querySelector('.p-status');
      const speeds = [0.75, 1, 1.25, 1.5];
      let si = 1;
      let seeking = false;

      function setStatus(msg) {
        if (!msg) { status.classList.remove('show'); status.textContent = ''; return; }
        status.textContent = msg; status.classList.add('show');
      }
      playBtn.addEventListener('click', async () => {
        document.querySelectorAll('audio').forEach(a => { if (a !== audio && !a.paused) a.pause(); });
        if (audio.paused) {
          try { await audio.play(); } catch (e) { setStatus('Không phát được audio — kiểm tra mạng rồi thử lại.'); }
        } else audio.pause();
      });
      audio.addEventListener('play', () => { playBtn.textContent = '⏸'; setStatus(''); });
      audio.addEventListener('pause', () => { playBtn.textContent = '▶'; });
      audio.addEventListener('ended', () => { playBtn.textContent = '▶'; seek.value = '100'; });
      audio.addEventListener('loadedmetadata', () => { timeEl.textContent = '0:00 / ' + fmtTime(audio.duration); });
      audio.addEventListener('timeupdate', () => {
        timeEl.textContent = fmtTime(audio.currentTime) + ' / ' + fmtTime(audio.duration);
        if (!seeking && isFinite(audio.duration) && audio.duration > 0) seek.value = String(audio.currentTime / audio.duration * 100);
      });
      audio.addEventListener('error', () => { setStatus('Không tải được audio — kiểm tra mạng rồi thử lại.'); });
      seek.addEventListener('input', () => { seeking = true; });
      const commitSeek = () => {
        if (isFinite(audio.duration) && audio.duration > 0) audio.currentTime = Number(seek.value) / 100 * audio.duration;
        seeking = false;
      };
      seek.addEventListener('change', commitSeek);
      seek.addEventListener('touchend', commitSeek);
      speedBtn.addEventListener('click', () => {
        si = (si + 1) % speeds.length;
        audio.playbackRate = speeds[si];
        speedBtn.textContent = speeds[si] + '×';
      });
      backBtn.addEventListener('click', () => {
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
      + '<p class="home-lead">Bản điện thoại tối ưu cho Android: chỉ giữ đúng danh sách cô giao, có audio, chấm điểm ngay, bản dịch P5 và cheat sheet.</p>'
      + '<div class="exam-banner' + (info.hot ? ' hot' : '') + '"><span class="exam-ico">⏳</span><div class="exam-text"><strong>' + esc(info.label) + '</strong><span>Giả định giờ thi 13:30 — nếu giờ khác cứ học theo thứ tự ưu tiên</span></div><span class="countdown" id="countdownVal">' + esc(info.value) + '</span></div>'
      + '<a class="continue-card" href="' + contHref + '"><span class="continue-ico' + (contOrange ? ' orange' : '') + '">' + contIcon + '</span><div class="continue-main"><div class="continue-label">' + contKicker + '</div><div class="continue-title">' + esc(contTitle) + '</div><div class="continue-sub">' + esc(contSub) + '</div></div><span class="continue-arrow">›</span></a>'
      + '</section>'
      + '<div class="section-heading"><h2>Chọn phần học</h2><span>Đã master ' + totalStats().done + '/' + totalStats().total + '</span></div>'
      + '<div class="sec-grid">' + cards + '</div>'
      + '<div class="home-note"><strong>Mẹo dùng nhanh:</strong> bấm vào từng topic để làm ngay; nút <strong>☆ Master</strong> lưu tiến độ trên máy. Cài app qua nút <strong>⬇ Cài app</strong> (hoặc Chrome ⋮ → Thêm vào màn hình chính) để học như app thật, kể cả khi mất mạng (audio cần mạng).<br><br><strong>Lưu ý:</strong> Reading P5 web chỉ có 7 heading nhưng đề thi thật có 8 heading (1 nhiễu). Web có nhiều topic thừa — bản này đã lọc đúng cô giao.</div>';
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
      body = '<div class="topic-list">' + items.map((it, i) => {
        const mn = it.mnemonic;
        return topicCard(sec, it, i + 1, '<span class="tc-tag orange">Nữ ' + esc(mn.nuCode) + '</span><span class="tc-tag orange">Nam ' + esc(mn.namCode) + '</span>' + (it.note ? '<span class="tc-tag warn">nhiều phiên bản</span>' : ''));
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
    const key = '<details class="acc"><summary>Xem nhanh thứ tự 7 heading + tiếng Việt</summary><div class="acc-body"><ol class="key-order">'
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
     LISTENING P3 — OPINION MATCH
  ========================================================= */
  const PILL = { Man: 'M', Woman: 'W', Both: 'B' };
  function pills(arr) {
    return '<span class="ans-pills">' + (arr || []).map(x => '<span class="ap ' + PILL[x] + '">' + PILL[x] + '</span>').join('') + '</span>';
  }
  function l3Body(item) {
    const mn = item.mnemonic;
    const rows = item.questions.map((q, i) => {
      const clean = String(q).replace(/^\s*\d+\.\s*/, '');
      const btns = '<button type="button" class="ans-btn" data-q="' + i + '" data-val="Man">Man (M)</button>'
        + '<button type="button" class="ans-btn" data-q="' + i + '" data-val="Woman">Woman (W)</button>'
        + '<button type="button" class="ans-btn" data-q="' + i + '" data-val="Both">Both (B)</button>';
      return '<div class="q-card" data-i="' + i + '"><div class="q-text"><span class="q-n">' + (i + 1) + '.</span>' + esc(clean) + '</div><div class="answers-row">' + btns + '</div><div class="q-fb" data-fb="' + i + '"></div></div>';
    }).join('');
    const mnHtml = '<div class="mnemonic"><div class="mnemonic-title">🧠 Bảng Mẹo Nhớ — ' + esc(mn.topic) + '</div>'
      + '<div class="mnemonic-sub">' + esc(mn.topicVi) + ' · Mã: <strong>0 = Both · 1 = Man · 2 = Woman</strong> · Audio web khớp: <strong>' + esc(mn.audioVoice) + '</strong></div>'
      + '<div class="code-row' + (mn.audioVoice === 'Giọng Nữ' ? ' hl' : '') + '"><div class="code-row-head"><span class="voice-badge' + (mn.audioVoice === 'Giọng Nữ' ? ' on' : '') + '">Giọng Nữ</span><span class="code-badge">' + esc(mn.nuCode) + '</span>' + pills(mn.nuAnswers) + (mn.audioVoice === 'Giọng Nữ' ? '<span class="voice-badge on">Audio này</span>' : '') + '</div><div class="code-lyric">' + esc(mn.lyrics) + '</div></div>'
      + '<div class="code-row' + (mn.audioVoice === 'Giọng Nam' ? ' hl' : '') + '"><div class="code-row-head"><span class="voice-badge' + (mn.audioVoice === 'Giọng Nam' ? ' on' : '') + '">Giọng Nam</span><span class="code-badge">' + esc(mn.namCode) + '</span>' + pills(mn.namAnswers) + (mn.audioVoice === 'Giọng Nam' ? '<span class="voice-badge on">Audio này</span>' : '') + '</div><div class="code-lyric">Đảo M↔W so với bản Nữ' + (mn.audioVoice === 'Khác' ? ' · Audio web hiện tại khác cả 2 bản — ưu tiên mã trong bảng' : '') + '</div></div>'
      + '</div>';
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
      else { showDock('Đúng <strong>' + correct + '/4</strong> — đối chiếu mã Nữ/Nam ở Bảng Mẹo Nhớ bên dưới rồi Làm lại nhé.', 'bad'); markAttn(firstBad); scrollToEl(firstBad); }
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
      const mn = it.mnemonic;
      deck.push({
        tag: 'P3 · Mã 4 chữ', cls: 'orange', q: it.title + ' — mã giọng Nữ / Nam?',
        a: '<div class="code-row hl"><div class="code-row-head"><span class="voice-badge on">Nữ</span><span class="code-badge">' + esc(mn.nuCode) + '</span>' + pills(mn.nuAnswers) + '</div></div>'
          + '<div class="code-row"><div class="code-row-head"><span class="voice-badge">Nam</span><span class="code-badge">' + esc(mn.namCode) + '</span>' + pills(mn.namAnswers) + '</div></div>'
      });
    });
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
    const p5 = DATA.p5.items.map(it => '<details class="cheat-topic"><summary>' + esc(it.title) + '</summary><div class="ct-body"><ol class="cheat-order">'
      + it.paragraphs.map(p => '<li><strong>' + esc(p.heading) + '</strong><span class="vi">' + esc(p.heading_vi) + '</span></li>').join('') + '</ol></div></details>').join('');
    const p3 = '<div class="code-mini-grid">' + DATA.l3.items.map(it => {
      const mn = it.mnemonic;
      return '<div class="code-mini"><div class="cm-t">' + esc(it.title) + '</div><div class="cm-c">Nữ ' + esc(mn.nuCode) + '</div><div class="cm-c">Nam ' + esc(mn.namCode) + '</div><div class="cm-sub">' + esc(mn.nuText) + '</div></div>';
    }).join('') + '</div>';
    const l2 = DATA.l2.items.map(it => '<details class="cheat-topic"><summary>' + esc(it.title) + '</summary><div class="ct-body"><div class="cheat-key-list">'
      + it.speakers.map(sp => '<div class="cheat-key-item"><span class="ck-label">' + esc(sp.label) + '</span><strong>' + String.fromCharCode(65 + sp.answerIndex) + '. ' + esc(sp.correctText) + '</strong></div>').join('') + '</div></div></details>').join('');
    const r4 = DATA.r4.items.map(it => '<details class="cheat-topic"><summary>' + esc(it.title) + (it.variant ? ' · ' + esc(it.variant) : '') + '</summary><div class="ct-body"><p style="margin:0 0 7px;font-size:12.3px;color:var(--muted)">' + esc(r4PairsText(it)) + '</p><div class="cheat-key-list">'
      + it.questions.map((q, i) => '<div class="cheat-key-item">Câu ' + (i + 1) + ': <strong>' + esc(q.answerName) + '</strong><span class="ck-sub">' + esc(q.text) + '</span></div>').join('') + '</div></div></details>').join('');
    const p2 = DATA.r23.items.map(it => '<details class="cheat-topic"><summary>' + esc(it.title) + '</summary><div class="ct-body"><div class="cheat-key-item"><span class="ck-label">Câu 0</span><strong>' + esc(it.fixed) + '</strong></div><div class="cheat-key-list" style="margin-top:6px">'
      + it.sentences.map((s, i) => '<div class="cheat-key-item"><strong>' + (i + 1) + '. ' + esc(s) + '</strong></div>').join('') + '</div></div></details>').join('');
    return topbar({ kicker: 'Cheat sheet', title: 'Tóm tắt trước giờ thi' })
      + '<div class="tab-head" style="padding-top:8px"><p>Chỉ nội dung cô giao — mở nhanh phần cần nhớ. Bấm từng dòng để xem.</p></div>'
      + '<div class="cheat-list">'
      + '<div class="note-card warn"><strong>Mẹo phòng thi:</strong> P5 gặp heading lạ → loại (đề thật có 8 heading, web chỉ 7). P4: 3 cặp + 1 câu lẻ. P1: “theatre” → chọn; giờ hẹn 5:30 / 6:30 / 7:30. Reading P2: nhớ từ khóa nối câu.</div>'
      + '<div class="group-label">Reading P5 · 13 topic cô giao</div>' + p5
      + '<div class="group-label">Listening P3 · 17 mã 2 giọng</div>' + p3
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
