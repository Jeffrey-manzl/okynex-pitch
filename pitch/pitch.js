/* OKYNEX final pitch: navigation, builds, 40-degree dive transition, live loops, presenter view, print. */
(() => {
  const root = document.documentElement;
  const deck = document.getElementById("deck");
  const streak = document.getElementById("streak");
  const slides = [...document.querySelectorAll(".sl")];
  const mode = root.classList.contains("pres") ? "pres" : root.classList.contains("embed") ? "embed" : "main";
  const print = root.classList.contains("print");
  // flat: every build shown at once (print, reduced motion); quiet: no motion (flat or the presenter's previews)
  const flat = print || matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (mode === "embed") root.classList.add("still");
  const quiet = root.classList.contains("still");
  const W = 1920, H = 1080, DX = Math.round(H / Math.tan((40 * Math.PI) / 180));
  const EASE = "cubic-bezier(0.16, 1, 0.3, 1)";

  slides.forEach((s, k) => {
    const n = document.createElement("span");
    n.className = "pn";
    n.textContent = String(k + 1).padStart(2, "0") + " / " + slides.length;
    s.append(n);
  });

  const stepsOf = (s) => (flat ? 0 : Math.max(0, ...[...s.querySelectorAll("[data-b],[data-s]")].map((e) => +(e.dataset.b ?? e.dataset.s))));
  const nextState = (n, b) => (b < stepsOf(slides[n]) ? [n, b + 1] : n < slides.length - 1 ? [n + 1, 0] : [n, b]);
  const prevState = (n, b) => (b > 0 ? [n, b - 1] : n > 0 ? [n - 1, stepsOf(slides[n - 1])] : [n, b]);

  /* builds */
  function apply(s, step) {
    if (flat) step = 99;
    s.querySelectorAll("[data-b]").forEach((e) => e.classList.toggle("in", +e.dataset.b <= step));
    s.querySelectorAll("[data-s]").forEach((e) => e.classList.toggle("on", +e.dataset.s <= step));
    s.querySelectorAll("[data-count]").forEach((e) => {
      const gate = e.closest("[data-b]");
      if ((gate && !gate.classList.contains("in")) || e.dataset.done) return;
      e.dataset.done = "1";
      countUp(e, gate);
    });
  }
  function reset(s) {
    s.querySelectorAll("[data-b],[data-s]").forEach((e) => e.classList.remove("in", "on"));
    s.querySelectorAll("[data-count]").forEach((e) => { if (e.dataset.final) e.textContent = e.dataset.final; delete e.dataset.done; });
  }
  function countUp(e, gate) {
    const fin = (e.dataset.final ??= e.textContent);
    const m = fin.match(/\d[\d,]*(\.\d+)?/);
    if (!m || quiet) return;
    const target = parseFloat(m[0].replace(/,/g, ""));
    const dec = m[1] ? m[1].length - 1 : 0;
    const comma = m[0].includes(",");
    const fmt = (v) => fin.replace(m[0], comma ? v.toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec }) : v.toFixed(dec));
    const delay = (parseFloat(getComputedStyle(gate || e).getPropertyValue("--d")) || 0) * 1000 + 200;
    const t0 = performance.now() + delay;
    e.textContent = fmt(0);
    const tick = (now) => {
      if (!e.dataset.done) return;
      const u = Math.min(1, Math.max(0, (now - t0) / 1500));
      e.textContent = u >= 1 ? fin : fmt(target * (1 - Math.pow(2, -10 * u)));
      if (u < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  /* live loops on the solution and the build-measure-learn slides */
  const ping = (el, cls = "ping") => { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); };
  const hooks = {
    "s-sol"(s) {
      const duo = s.querySelector(".duo"), phone = duo.querySelector(".phone");
      const cell = duo.querySelector('[data-live="cell"]'), chip = duo.querySelector('[data-live="chip"]'), notes = duo.querySelector('[data-live="notes"]');
      const states = [["lecture", "next", "next", "274"], ["class", "doing", "next", "287"], ["quiz", "doing", "doing", "287"], ["today", "done", "done", "287"]];
      const set = (k) => {
        const [screen, c, ch, n] = states[k];
        duo.dataset.show = phone.dataset.show = screen;
        if (cell.dataset.state !== c) { cell.dataset.state = c; if (!quiet) ping(cell); }
        if (chip.dataset.state !== ch) { chip.dataset.state = ch; if (!quiet) ping(chip); }
        if (notes.textContent !== n) { notes.textContent = n; if (!quiet) ping(notes); }
      };
      if (quiet) return set(1);
      let k = 0;
      set(k);
      const t = setInterval(() => set((k = (k + 1) % states.length)), 3000);
      return () => clearInterval(t);
    },
    "s-bml"(s) {
      const phone = s.querySelector(".ev-phone"), con = s.querySelector(".con"), count = s.querySelector(".con-n");
      const rows = [...s.querySelectorAll(".flow li")];
      const states = [["course", "1", "0"], ["lock", "2", "0"], ["eval", "3", "3"], ["open", "4", "4"], ["open", "5", "5"]];
      let later;
      const set = (k) => {
        const [screen, st, n] = states[k];
        rows.forEach((r, j) => r.classList.toggle("on", j === k && !quiet));
        phone.dataset.show = screen;
        con.dataset.st = k === 0 && !quiet ? "0" : st;
        count.textContent = n;
        clearTimeout(later);
        if (k === 0 && !quiet) later = setTimeout(() => (con.dataset.st = "1"), 1100);
      };
      if (quiet) return set(4);
      let k = 0;
      set(k);
      const t = setInterval(() => set((k = (k + 1) % states.length)), 2800);
      return () => { clearInterval(t); clearTimeout(later); };
    },
  };
  let stop = null;
  function enter(s) {
    if (stop) stop();
    stop = null;
    for (const key in hooks) if (s.classList.contains(key)) stop = hooks[key](s) || null;
  }

  /* cold open: a 15 s title sequence over the final frame; each element gets one animation per property, filled both ways */
  const FILM = 15000;
  let film = null;
  function track(el, prop, stops, extra) {
    const kf = stops.map(([ms, v, ease]) => ({ offset: ms / FILM, [prop]: v, easing: ease || "linear" }));
    if (stops[0][0] > 0) kf.unshift({ offset: 0, [prop]: stops[0][1] });
    if (stops[stops.length - 1][0] < FILM) kf.push({ offset: 1, [prop]: stops[stops.length - 1][1] });
    return el.animate(kf, { duration: FILM, fill: "both", ...extra });
  }
  function filmPlay(s) {
    const q = (sel) => s.querySelector(sel), k = deck.getBoundingClientRect().width / W;
    const OUT = "cubic-bezier(0.16, 1, 0.3, 1)", INOUT = "cubic-bezier(0.65, 0, 0.35, 1)";
    // where the folded falcon has to land: the O of the wordmark, measured before anything moves
    const bird = q(".bird"), pill = q(".b-pill").getBoundingClientRect(), o = q(".wm-o").getBoundingClientRect(), b = bird.getBoundingClientRect();
    const sc = o.width / pill.width;
    const tx = (o.left - b.left - (pill.left - b.left) * sc) / k, ty = (o.top - b.top - (pill.top - b.top) * sc) / k;
    const fold = `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px) scale(${sc.toFixed(4)})`;
    const dive = "translate(-1226px, -1028px) scale(0.55)";
    const a = [
      ...[q(".lb-t"), q(".lb-b")].map((el) => track(el, "transform", [[0, "scaleY(0)", OUT], [1000, "scaleY(1)"], [11300, "scaleY(1)", INOUT], [12500, "scaleY(0)"]])),
      track(q(".grain"), "opacity", [[0, 0], [1600, 0.09], [11300, 0.09], [12600, 0]]),
      track(q(".vig"), "opacity", [[0, 0], [1600, 0.95, "ease-in-out"], [4500, 0.65, "ease-in-out"], [7500, 0.95, "ease-in-out"], [10500, 0.7, "ease-in-out"], [12600, 0.55]]),
      track(q(".cut"), "transform", [[900, "rotate(40deg) scaleX(0)", OUT], [1700, "rotate(40deg) scaleX(1)"]]),
      track(q(".cut"), "opacity", [[900, 0], [1000, 0.9], [2600, 0.9], [3600, 0]]),
      track(q(".speed"), "opacity", [[1200, 0], [1700, 1], [3800, 1], [5200, 0.45], [11300, 0.45], [12600, 1]]),
      track(bird, "transform", [[1400, dive, OUT], [3600, "none"], [9900, "none", INOUT], [11100, fold]]),
      track(bird, "filter", [[1400, "blur(14px)", OUT], [3200, "blur(0px)"]]),
      track(bird, "opacity", [[1400, 0], [1700, 1], [11100, 1], [11450, 0]]),
      track(q(".b-pill"), "opacity", [[9100, 0, "ease-out"], [9700, 1]]),
      track(q(".b-fal"), "opacity", [[9500, 1, "ease-out"], [10000, 0]]),
      ...[...s.querySelectorAll(".open-h .w")].flatMap((w, n) => [
        track(w, "opacity", [[3900 + n * 210, 0, "ease-out"], [4700 + n * 210, 1]]),
        track(w, "transform", [[3900 + n * 210, "translateY(34px)", OUT], [4900 + n * 210, "none"]]),
      ]),
      track(q(".open-p"), "opacity", [[7300, 0, "ease-out"], [8500, 1]]),
      track(q(".open-p"), "transform", [[7300, "translateY(18px)", OUT], [8700, "none"]]),
      track(q(".wm-o"), "opacity", [[11050, 0], [11400, 1]]),
      ...[...s.querySelectorAll(".wl")].flatMap((l, n) => [
        track(l, "opacity", [[11300 + n * 140, 0, "ease-out"], [11800 + n * 140, 1]]),
        track(l, "transform", [[11300 + n * 140, "translateY(70px)", OUT], [12000 + n * 140, "none"]]),
      ]),
      track(q(".kick"), "opacity", [[0, 0.5], [11300, 0.5], [12500, 1]]),
      track(q(".tagline"), "opacity", [[12500, 0, "ease-out"], [13100, 1]]),
      track(q(".tagline"), "transform", [[12500, "translateY(14px) scale(1.06)", OUT], [13400, "none"]]),
      track(q(".purpose"), "opacity", [[13500, 0, "ease-in-out"], [14800, 1]]),
      track(q(".pn"), "opacity", [[12500, 0], [13300, 1]]),
      track(s, "opacity", [[12500, 0], [13300, 1]], { pseudoElement: "::after" }),
    ];
    s.classList.add("filming");
    a[0].onfinish = () => { if (film && film.a === a) filmStop(); };
    film = { s, a };
  }
  function filmStop() {
    if (!film) return;
    film.a.forEach((x) => x.cancel());
    film.s.classList.remove("filming");
    film = null;
  }
  function filmSkip() {
    if (!film || !film.a.some((x) => x.playState === "running")) return false;
    filmStop();
    return true;
  }

  /* navigation and the dive transition */
  let i = 0, step = 0, anims = [], seq = 0;
  const poly = (x, back) => back
    ? `polygon(${x}px 0px, 4000px 0px, 4000px ${H}px, ${x + DX}px ${H}px)`
    : `polygon(-4000px 0px, ${x}px 0px, ${x + DX}px ${H}px, -4000px ${H}px)`;
  const band = (x) => `polygon(${x - 22}px 0px, ${x}px 0px, ${x + DX}px ${H}px, ${x + DX - 22}px ${H}px)`;
  function wipe(next, prev, dir) {
    const a = -DX - 60, z = W + 60;
    const [x0, x1] = dir > 0 ? [a, z] : [z, a];
    const o = { duration: 1050, easing: EASE };
    prev.classList.add("out");
    anims = [
      next.animate([{ clipPath: poly(x0, dir < 0) }, { clipPath: poly(x1, dir < 0) }], o),
      streak.animate([{ clipPath: band(x0) }, { clipPath: band(x1) }], o),
      prev.animate([{ transform: "none" }, { transform: `translate(${dir * 70}px, ${dir * 59}px)` }], o),
    ];
    anims[0].onfinish = () => prev.classList.remove("out");
  }
  function show(n, b, animate) {
    anims.forEach((a) => a.finish());
    anims = [];
    const prev = slides[i], next = slides[n], token = ++seq, moved = n !== i || !next.classList.contains("cur");
    const opening = !quiet && !moved && n === 0 && i === 0 && step === 0 && b === 1;
    filmStop();
    if (moved) {
      if (stop) stop();
      stop = null;
      reset(next);
      prev.classList.remove("cur");
      next.classList.add("cur");
      if (animate && !quiet && prev !== next) wipe(next, prev, n > i ? 1 : -1);
    }
    i = n;
    step = b;
    const run = () => { if (token !== seq) return; apply(next, step); if (moved) enter(next); if (opening) filmPlay(next); };
    if (moved && !quiet) setTimeout(run, 40); else run();
    deck.style.setProperty("--p", (i + 1) / slides.length);
    document.querySelector("#prog i").style.setProperty("--p", (i + 1) / slides.length);
    if (mode === "main") {
      history.replaceState(null, "", "#" + (i + 1) + (step ? "." + step : ""));
      notesPane();
      send({ type: "state", i, step });
    }
  }
  const go = ([n, b]) => { if (n !== i || b !== step) show(n, b, true); };

  /* sync between deck and presenter: absolute state, so duplicate delivery is harmless */
  const bc = mode !== "embed" && "BroadcastChannel" in window ? new BroadcastChannel("okynex-pitch") : null;
  let pw = null;
  function send(m) {
    if (bc) bc.postMessage(m);
    const w = mode === "pres" ? window.opener : pw;
    try { if (w && !w.closed) w.postMessage(m, "*"); } catch (err) { /* window gone */ }
  }
  function receive(m) {
    if (!m || typeof m !== "object") return;
    if (mode === "main" && m.type === "goto") {
      if (film && (m.i > i || m.step > step) && filmSkip()) return send({ type: "state", i, step });
      go([m.i, m.step]);
    }
    if (mode === "main" && m.type === "hello") send({ type: "state", i, step });
    if (mode === "embed" && m.type === "show") show(m.i, m.step, false);
    if (mode === "pres" && m.type === "state") presenterShow(m.i, m.step);
  }
  if (bc) bc.onmessage = (e) => receive(e.data);
  addEventListener("message", (e) => receive(e.data));

  /* speaker notes overlay on the main screen */
  const pane = document.getElementById("spk-pane");
  function notesPane() {
    if (pane.hidden) return;
    const s = slides[i];
    pane.innerHTML = `<b>${i + 1} / ${slides.length} · about ${s.dataset.t}s · build ${step} of ${stepsOf(s)}</b><br>` + noteHtml(s, step);
  }
  const noteHtml = (s, b) => s.querySelector(".spk").textContent.trim().split("[click]")
    .map((part, k) => (k === b ? `<mark>${part.trim()}</mark>` : part.trim())).join(" <b>[click]</b> ");

  /* keys */
  addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || mode === "embed") return;
    const k = e.key, cur = mode === "pres" ? presState : [i, step];
    let target = null;
    if (["ArrowRight", "ArrowDown", "PageDown", " ", "Enter"].includes(k)) target = nextState(...cur);
    else if (["ArrowLeft", "ArrowUp", "PageUp", "Backspace"].includes(k)) target = prevState(...cur);
    else if (k === "Home") target = [0, 0];
    else if (k === "End") target = [slides.length - 1, stepsOf(slides[slides.length - 1])];
    else if (k === "f" || k === "F") return document.fullscreenElement ? document.exitFullscreen() : root.requestFullscreen();
    else if ((k === "p" || k === "P") && mode === "main") { pw = open(location.href.split(/[?#]/)[0] + "?presenter", "okynex-presenter", "width=1440,height=900"); return; }
    else if ((k === "s" || k === "S") && mode === "main") { pane.hidden = !pane.hidden; return notesPane(); }
    else return;
    e.preventDefault();
    if (mode === "main" && film && (target[0] > i || target[1] > step) && filmSkip()) return;
    if (mode === "pres") { presenterShow(...target); send({ type: "goto", i: target[0], step: target[1] }); }
    else go(target);
  });
  if (mode === "main") deck.addEventListener("click", () => { if (!filmSkip()) go(nextState(i, step)); });

  /* presenter view: current and next as live previews, notes, timer */
  let presState = [0, 0], frames = [], started = Date.now();
  function presenter() {
    const pv = document.createElement("div");
    pv.id = "pv";
    pv.innerHTML = `<div class="pv-top"><b class="pv-clock">00:00</b><span class="pv-pace"></span><span class="pv-pos"></span><button type="button">Restart timer</button></div>
      <div class="pv-main"><div class="pv-shot"><iframe title="Current slide"></iframe></div><div class="pv-notes"></div></div>
      <div class="pv-side"><span class="pv-label">Next</span><div class="pv-shot"><iframe title="Next"></iframe></div></div>`;
    document.body.append(pv);
    const src = location.href.split(/[?#]/)[0] + "?embed";
    frames = [...pv.querySelectorAll("iframe")];
    frames.forEach((f) => { f.addEventListener("load", () => presenterShow(...presState)); f.src = src; });
    const fit = () => frames.forEach((f) => (f.style.transform = `scale(${f.parentElement.clientWidth / W})`));
    new ResizeObserver(fit).observe(pv);
    pv.querySelector("button").addEventListener("click", () => (started = Date.now()));
    const plan = slides.map((s) => +s.dataset.t);
    const mmss = (sec) => (sec < 0 ? "-" : "") + String(Math.floor(Math.abs(sec) / 60)).padStart(2, "0") + ":" + String(Math.floor(Math.abs(sec) % 60)).padStart(2, "0");
    setInterval(() => {
      const el = (Date.now() - started) / 1000, [n] = presState;
      const due = plan.slice(0, n).reduce((a, b) => a + b, 0);
      pv.querySelector(".pv-clock").textContent = mmss(el);
      const pace = pv.querySelector(".pv-pace");
      pace.textContent = `planned at this slide ${mmss(due)} to ${mmss(due + plan[n])} of ${mmss(plan.reduce((a, b) => a + b, 0))}`;
      pace.classList.toggle("late", el > due + plan[n]);
    }, 250);
    send({ type: "hello" });
    presenterShow(0, 0);
  }
  function presenterShow(n, b) {
    presState = [n, b];
    const [nn, nb] = nextState(n, b);
    frames[0]?.contentWindow?.postMessage({ type: "show", i: n, step: b }, "*");
    frames[1]?.contentWindow?.postMessage({ type: "show", i: nn, step: nb }, "*");
    const s = slides[n];
    const pv = document.getElementById("pv");
    if (!pv) return;
    pv.querySelector(".pv-pos").textContent = `slide ${n + 1} / ${slides.length} · build ${b} of ${stepsOf(s)} · about ${s.dataset.t}s`;
    pv.querySelector(".pv-notes").innerHTML = noteHtml(s, b);
  }

  /* scale the 1920 x 1080 stage to the window, letterboxed */
  const fit = () => deck.style.setProperty("--k", Math.min(innerWidth / W, innerHeight / H));

  if (mode === "pres") presenter();
  else if (print) slides.forEach((s) => { apply(s, 99); for (const key in hooks) if (s.classList.contains(key)) hooks[key](s); });
  else {
    fit();
    addEventListener("resize", fit);
    const h = location.hash.match(/^#(\d+)(?:\.(\d+))?/);
    const n = h ? Math.min(slides.length, Math.max(1, +h[1])) - 1 : 0;
    show(n, h && h[2] ? Math.min(+h[2], stepsOf(slides[n])) : 0, false);
  }
  window.deck = { show, state: () => [i, step], slides };
})();
