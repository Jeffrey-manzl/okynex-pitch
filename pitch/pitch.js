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

  /* sound: everything synthesized with Web Audio, nothing loaded. Silent until a key or pointer press in this window arms it;
     M mutes. Each beat plays on its own bus, so navigating or skipping cuts it within ~50 ms. ?nosound disables it,
     ?soundcheck plays every cue once after arming, ?sounddebug logs every scheduled cue to window.__sound. */
  const SOUND = (() => {
    const q = location.search, off = print || mode !== "main" || /nosound/.test(q), debug = /sounddebug/.test(q);
    let ctx = null, master = null, bus = null, noise = null, muted = false;
    let chaosOn = false, chaosT = 0, custom = null;
    const pending = new Set(), customLive = new Set();
    // shortcut: local-only tones in sounds/ (the presenter's own copies of the Mac's iPhone alert tones) replace the synthesized chime;
    // the folder is never published, so the online deck falls back to the synthesis
    const customs = [];
    function loadCustom() {
      const files = [["tritone.m4a", 3], ["note.m4a", 1], ["received.m4a", 2], ["ding.m4a", 1], ["notify.m4a", 3], ["notify.mp3", 3], ["notify.wav", 3]];
      for (const [name, weight] of files) {
        const a = new Audio();
        a.preload = "auto";
        a.oncanplaythrough = () => { a.oncanplaythrough = null; for (let k = 0; k < weight; k++) customs.push(a); custom = true; log("tone:" + name, 0); };
        a.onerror = () => {};
        a.src = "sounds/" + name;
      }
    }
    function playCustom(ms, gain) {
      const id = setTimeout(() => {
        pending.delete(id);
        if (!on() || !customs.length) return;
        const a = customs[Math.floor(Math.random() * customs.length)].cloneNode();
        a.volume = Math.min(0.95, gain * 1.9);
        a.playbackRate = 0.97 + Math.random() * 0.06;
        customLive.add(a);
        a.onended = () => customLive.delete(a);
        a.play().catch(() => customLive.delete(a));
      }, Math.max(0, ms));
      pending.add(id);
    }
    const live = new Set();
    const log = (name, ms) => { if (debug) (window.__sound ||= []).push({ name, ms: Math.round(ms), t: Math.round(performance.now()) }); };
    function arm() {
      if (off) return;
      if (!ctx) {
        ctx = new AudioContext();
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -20; comp.knee.value = 10; comp.ratio.value = 6; comp.attack.value = 0.004; comp.release.value = 0.2;
        master = ctx.createGain();
        master.gain.value = 1;
        master.connect(comp).connect(ctx.destination);
        noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
        const d = noise.getChannelData(0);
        for (let n = 0; n < d.length; n++) d[n] = Math.random() * 2 - 1;
        newBus();
        loadCustom();
        if (/soundcheck/.test(q)) setTimeout(check, 400);
      }
      if (ctx.state === "suspended") ctx.resume().catch(() => {});
    }
    function newBus() { bus = ctx.createGain(); bus.connect(master); }
    if (!off) { addEventListener("keydown", arm, true); addEventListener("pointerdown", arm, true); if (debug) arm(); }
    const on = () => ctx && !muted;
    const at = (ms) => ctx.currentTime + Math.max(0, ms) / 1000;
    const run = (node, start, end) => { node.start(start); node.stop(end); live.add(node); node.onended = () => live.delete(node); };
    const env = (g, start, peak, attack, decay) => { g.gain.setValueAtTime(0.0001, start); g.gain.exponentialRampToValueAtTime(peak, start + attack); g.gain.exponentialRampToValueAtTime(0.0001, start + attack + decay); };
    const pan = (v) => { const p = ctx.createStereoPanner(); p.pan.value = v; p.connect(bus); return p; };
    const noiseSrc = () => { const n = ctx.createBufferSource(); n.buffer = noise; n.loop = true; return n; };
    const api = {
      bing(ms, f = 1047, gain = 0.3, p = 0) { // a short bell: sine plus two inharmonic partials
        log("bing", ms); if (!on()) return;
        const t = at(ms), dest = pan(p);
        for (const [hz, g, dec] of [[f, 1, 0.55], [f * 2.76, 0.28, 0.25], [f * 5.4, 0.08, 0.12]]) {
          const o = ctx.createOscillator(), e = ctx.createGain();
          o.frequency.value = hz; env(e, t, gain * g, 0.004, dec); o.connect(e).connect(dest); run(o, t, t + dec + 0.05);
        }
      },
      tri(ms, gain = 0.3, p = 0, base = 1568) { // a glassy three-note phone chime, synthesized (not any vendor's recording)
        log("tri", ms); if (!on()) return;
        if (custom) return playCustom(ms, gain);
        const t = at(ms), dest = pan(p);
        [base, base * 1.26, base * 1.5].forEach((f, k) => {
          const s0 = t + k * 0.075;
          for (const [hz, g, dec] of [[f, 1, 0.36], [f * 2, 0.22, 0.18], [f * 3.01, 0.07, 0.1]]) {
            const o = ctx.createOscillator(), e = ctx.createGain();
            o.frequency.value = hz; env(e, s0, gain * g, 0.003, dec); o.connect(e).connect(dest); run(o, s0, s0 + dec + 0.05);
          }
        });
      },
      pop(ms, gain = 0.3, p = 0) { // a short messenger pop: a sine falling an octave in 70 ms
        log("pop", ms); if (!on()) return;
        const t = at(ms), o = ctx.createOscillator(), e = ctx.createGain();
        o.frequency.setValueAtTime(1900 + Math.random() * 500, t); o.frequency.exponentialRampToValueAtTime(950, t + 0.07);
        env(e, t, gain, 0.002, 0.11); o.connect(e).connect(pan(p)); run(o, t, t + 0.16);
      },
      vibrate(ms, dur = 900, gain = 0.4, hz = 160) { // a phone motor rattling on a wooden table: sawtooth chopped at ~30 Hz plus a band-passed rattle
        log("vibrate", ms); if (!on()) return;
        const t = at(ms), d = dur / 1000, o = ctx.createOscillator(), am = ctx.createOscillator(), amg = ctx.createGain(), vca = ctx.createGain();
        const lp = ctx.createBiquadFilter(), e = ctx.createGain(), n = noiseSrc(), bp = ctx.createBiquadFilter(), ne = ctx.createGain();
        o.type = "sawtooth"; o.frequency.value = hz; am.type = "square"; am.frequency.value = 27 + Math.random() * 7;
        amg.gain.value = 0.5; vca.gain.value = 0.5; am.connect(amg).connect(vca.gain);
        lp.type = "lowpass"; lp.frequency.value = 650; bp.type = "bandpass"; bp.frequency.value = 2300; bp.Q.value = 2.5; ne.gain.value = 0.35;
        e.gain.setValueAtTime(0.0001, t); e.gain.exponentialRampToValueAtTime(gain, t + 0.03); e.gain.setValueAtTime(gain, t + d - 0.06); e.gain.exponentialRampToValueAtTime(0.0001, t + d);
        o.connect(lp).connect(vca); n.connect(bp).connect(ne).connect(vca); vca.connect(e).connect(pan(Math.random() * 1.2 - 0.6));
        run(o, t, t + d + 0.05); run(am, t, t + d + 0.05); run(n, t, t + d + 0.05);
      },
      chaos(ms) { // keeps every phone going, chime after chime, until the next cut
        log("chaos", ms); if (!on()) return;
        const tones = [1568, 1319, 1760, 1397, 1175];
        const fire = () => {
          if (!chaosOn || !on()) return;
          const r = Math.random(), p = Math.random() * 1.6 - 0.8;
          if (r < 0.5) api.tri(0, 0.34 + Math.random() * 0.12, p, tones[Math.floor(Math.random() * tones.length)]);
          else if (r < 0.8) api.pop(0, 0.36, p);
          else api.vibrate(0, 450 + Math.random() * 450, 0.42, 140 + Math.random() * 60);
          chaosT = setTimeout(fire, 70 + Math.random() * 230);
        };
        chaosOn = true;
        chaosT = setTimeout(fire, Math.max(0, ms));
      },
      buzz(ms, gain = 0.32) { // a phone vibrating on a table: two pulses of low sawtooth plus a band-passed rattle
        log("buzz", ms); if (!on()) return;
        const t = at(ms), o = ctx.createOscillator(), lp = ctx.createBiquadFilter(), e = ctx.createGain(), n = noiseSrc(), bp = ctx.createBiquadFilter(), ne = ctx.createGain();
        o.type = "sawtooth"; o.frequency.value = 170; lp.type = "lowpass"; lp.frequency.value = 420;
        bp.type = "bandpass"; bp.frequency.value = 2600; bp.Q.value = 3;
        for (const [g, v] of [[e, gain], [ne, gain * 0.25]]) {
          g.gain.setValueAtTime(0, t);
          for (const k of [0, 0.32]) { g.gain.setValueAtTime(0, t + k); g.gain.linearRampToValueAtTime(v, t + k + 0.02); g.gain.setValueAtTime(v, t + k + 0.2); g.gain.linearRampToValueAtTime(0, t + k + 0.24); }
        }
        o.connect(lp).connect(e).connect(bus); n.connect(bp).connect(ne).connect(bus);
        run(o, t, t + 0.6); run(n, t, t + 0.6);
      },
      drone(ms, rise, gain = 0.2, dur = 120000) { // a low swell that builds tension, held until the next cut
        log("drone", ms); if (!on()) return;
        const t = at(ms), r = rise / 1000, end = t + dur / 1000, e = ctx.createGain(), n = noiseSrc(), lp = ctx.createBiquadFilter();
        e.gain.setValueAtTime(0.0001, t); e.gain.exponentialRampToValueAtTime(gain, t + r); e.connect(bus);
        [55, 82.4, 110.3].forEach((hz, k) => { const o = ctx.createOscillator(); o.type = k === 2 ? "triangle" : "sine"; o.frequency.setValueAtTime(hz, t); o.frequency.linearRampToValueAtTime(hz * 1.06, t + r); o.connect(e); run(o, t, end); });
        lp.type = "lowpass"; lp.frequency.setValueAtTime(200, t); lp.frequency.linearRampToValueAtTime(700, t + r);
        n.connect(lp).connect(e); run(n, t, end);
      },
      whoosh(ms, dur = 1200) { // white noise through a band-pass sweeping 400 Hz to 4 kHz
        log("whoosh", ms); if (!on()) return;
        const t = at(ms), d = dur / 1000, n = noiseSrc(), bp = ctx.createBiquadFilter(), e = ctx.createGain();
        bp.type = "bandpass"; bp.Q.value = 1.4; bp.frequency.setValueAtTime(400, t); bp.frequency.exponentialRampToValueAtTime(4000, t + d);
        e.gain.setValueAtTime(0.0001, t); e.gain.exponentialRampToValueAtTime(0.7, t + d * 0.7); e.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.25);
        n.connect(bp).connect(e).connect(pan(-0.3)); run(n, t, t + d + 0.3);
      },
      tinkle(ms, gain = 0.08) { // a glassy break: three tiny high pings
        log("tinkle", ms); if (!on()) return;
        const t = at(ms), dest = pan(Math.random() * 1.2 - 0.6);
        for (let k = 0; k < 3; k++) {
          const o = ctx.createOscillator(), e = ctx.createGain(), s0 = t + k * 0.035 + Math.random() * 0.02;
          o.frequency.value = 2600 + Math.random() * 3400; env(e, s0, gain, 0.002, 0.14 + Math.random() * 0.1); o.connect(e).connect(dest); run(o, s0, s0 + 0.3);
        }
      },
      sub(ms) { // a deep, warm hit: falling sine plus a soft click
        log("sub", ms); if (!on()) return;
        const t = at(ms), o = ctx.createOscillator(), e = ctx.createGain(), c = ctx.createBufferSource(), hp = ctx.createBiquadFilter(), ce = ctx.createGain();
        o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.35); env(e, t, 0.95, 0.008, 1.6); o.connect(e).connect(bus); run(o, t, t + 1.8);
        c.buffer = noise; hp.type = "highpass"; hp.frequency.value = 2000; env(ce, t, 0.25, 0.001, 0.02); c.connect(hp).connect(ce).connect(bus); run(c, t, t + 0.05);
      },
      shimmer(ms, dur = 1400) { // airy high noise that swells with the light sweep
        log("shimmer", ms); if (!on()) return;
        const t = at(ms), d = dur / 1000, n = noiseSrc(), hp = ctx.createBiquadFilter(), e = ctx.createGain();
        hp.type = "highpass"; hp.frequency.value = 6500;
        e.gain.setValueAtTime(0.0001, t); e.gain.exponentialRampToValueAtTime(0.07, t + d / 2); e.gain.exponentialRampToValueAtTime(0.0001, t + d);
        n.connect(hp).connect(e).connect(bus); run(n, t, t + d + 0.05);
      },
      tick(ms = 0) {
        log("tick", ms); if (!on()) return;
        const t = at(ms), o = ctx.createOscillator(), e = ctx.createGain();
        o.frequency.value = 2200; env(e, t, 0.05, 0.002, 0.04); o.connect(e).connect(bus); run(o, t, t + 0.08);
      },
      stop() { // the hard cut: fade the current bus in ~40 ms, stop everything on it, start a fresh bus
        chaosOn = false; clearTimeout(chaosT);
        pending.forEach((id) => clearTimeout(id)); pending.clear();
        customLive.forEach((a) => a.pause()); customLive.clear();
        if (!ctx) return;
        log("stop", 0);
        const now = ctx.currentTime, old = bus;
        old.gain.setTargetAtTime(0, now, 0.012);
        live.forEach((n) => { try { n.stop(now + 0.06); } catch (err) { /* already stopped */ } });
        live.clear();
        setTimeout(() => old.disconnect(), 200);
        newBus();
      },
      toggle() { muted = !muted; if (muted) api.stop(); return api.status(); },
      status() { return off ? "off" : muted ? "muted" : !ctx || ctx.state !== "running" ? "not armed (press a key in the deck window)" : "on"; },
    };
    function check() { // every cue once, so the room speakers can be tested
      api.buzz(0); api.vibrate(700, 800, 0.42); [1568, 1319, 1760].forEach((f, k) => api.tri(1700 + k * 330, 0.4, k - 1, f)); api.pop(2900, 0.4);
      api.drone(2400, 1800, 0.2, 2600); api.whoosh(5400); [6800, 7000, 7200].forEach((ms) => api.tinkle(ms));
      api.sub(8000); api.shimmer(9400); api.tick(11200);
    }
    api.check = () => { arm(); check(); };
    return api;
  })();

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
      else if (e.closest(".s-gold, .s-mkt, .s-fin, .s-ask")) SOUND.tick();
    };
    requestAnimationFrame(tick);
  }

  /* live loops on the solution and the build-measure-learn slides */
  const ping = (el, cls = "ping") => { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); };
  const hooks = {
    "s-night"(s) {
      if (quiet) return;
      const c = s.querySelector(".dust"), x = c.getContext("2d");
      const motes = Array.from({ length: 70 }, () => ({ x: Math.random() * c.width, y: Math.random() * c.height, v: 0.03 + Math.random() * 0.12, r: 0.4 + Math.random() * 1.1, a: 0.25 + Math.random() * 0.6, p: Math.random() * 6.28 }));
      x.fillStyle = "#FFE2B8";
      let raf = 0;
      const tick = (now) => {
        x.clearRect(0, 0, c.width, c.height);
        for (const m of motes) {
          m.y = (m.y + m.v) % c.height;
          m.x += Math.sin(now / 2400 + m.p) * 0.08;
          x.globalAlpha = m.a * (0.55 + 0.45 * Math.sin(now / 1100 + m.p));
          x.beginPath(); x.arc(m.x, m.y, m.r, 0, 6.283); x.fill();
        }
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
      // every 5 to 7 s the phone buzzes on the desk, until the storm starts
      const phone = s.querySelector(".phone-d");
      let bz = 0;
      const loop = () => { bz = setTimeout(() => { if (slides[i] === s && step === 0) { ping(phone, "buzz"); SOUND.buzz(0); } loop(); }, 5000 + Math.random() * 2000); };
      loop();
      return () => { cancelAnimationFrame(raf); clearTimeout(bz); };
    },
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

  /* films: some slides play a timed beat when entered forward (step 0) or advanced (step n). Each element gets one
     animation per property, filled both ways; CSS holds every beat's end state, so cancelling a film snaps to it. */
  const OUT = "cubic-bezier(0.16, 1, 0.3, 1)", INOUT = "cubic-bezier(0.65, 0, 0.35, 1)", FALL = "cubic-bezier(0.5, 0, 0.9, 0.45)";
  let film = null;
  const timeline = (T) => (el, prop, stops, extra) => {
    const kf = stops.map(([ms, v, ease]) => ({ offset: ms / T, [prop]: v, easing: ease || "linear" }));
    if (stops[0][0] > 0) kf.unshift({ offset: 0, [prop]: stops[0][1] });
    if (stops[stops.length - 1][0] < T) kf.push({ offset: 1, [prop]: stops[stops.length - 1][1] });
    return el.animate(kf, { duration: T, fill: "both", ...extra });
  };
  // an element's box in stage pixels, whatever the current scale
  const box = (el) => {
    const d = deck.getBoundingClientRect(), r = el.getBoundingClientRect(), k = d.width / W;
    return { x: (r.left - d.left) / k, y: (r.top - d.top) / k, w: r.width / k, h: r.height / k };
  };
  // transform (origin 0 0) that puts box `from` (inside element box `el`) onto box `to`
  const flip = (el, from, to) => {
    const sc = to.w / from.w;
    return `translate(${(to.x - el.x - (from.x - el.x) * sc).toFixed(1)}px, ${(to.y - el.y - (from.y - el.y) * sc).toFixed(1)}px) scale(${sc.toFixed(4)})`;
  };
  const DIVE = "translate(-1226px, -1028px) scale(0.55)";
  const FILMS = {
    "s-night": {
      1(s) { // the storm
        const t = timeline(6200), q = (x) => s.querySelector(x), ph = q(".phone-d");
        const px = ph.offsetLeft + ph.offsetWidth / 2, py = ph.offsetTop;
        const count = q(".unread b"), t0 = performance.now() + 400;
        const tick = (now) => {
          if (!film || film.s !== s) return void (count.textContent = "999+");
          const u = Math.min(1, Math.max(0, (now - t0) / 5600));
          count.textContent = u >= 1 ? "999+" : String(Math.round(999 * u ** 2.2));
          if (u < 1) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
        // the phones go crazy: 64 chimes and pops, ever faster and louder, four phones vibrating, a drone underneath, then chaos until the cut
        const tones = [1568, 1319, 1760, 1397, 1175];
        SOUND.drone(0, 5600, 0.26);
        for (let k = 0; k < 64; k++) {
          const u = k / 63, ms = 380 + 5400 * (1 - (1 - u) ** 2.2), g = 0.18 + 0.34 * u, p = Math.random() * 1.6 - 0.8;
          if (k % 3 === 1) SOUND.pop(ms + 40, g * 0.9, -p); else SOUND.tri(ms, g, p, tones[k % 5]);
        }
        [[300, 158], [1400, 182], [2600, 146], [3600, 196]].forEach(([start, hz], ph) => {
          for (let ms = start; ms < 6200; ms += 650 + ph * 90) SOUND.vibrate(ms, 480, 0.3 + (ms / 6200) * 0.25, hz);
        });
        SOUND.chaos(6200);
        s.classList.remove("quake", "quake2");
        setTimeout(() => { if (film && film.s === s) s.classList.add("quake"); }, 3000);
        setTimeout(() => { if (film && film.s === s) s.classList.add("quake2"); }, 5000);
        const cards = [...s.querySelectorAll(".nc")], last = Math.max(1, cards.length - 1);
        return [
          t(q(".kick"), "opacity", [[200, 0], [1000, 1]]),
          t(q(".phone-d .glow"), "opacity", [[0, 0], [300, 1]]),
          t(q(".unread"), "opacity", [[300, 0], [800, 1]]),
          ...[...s.querySelectorAll(".nc")].flatMap((c, n) => {
            const at = 400 + 4400 * (1 - (1 - n / last) ** 2), dx = px - (c.offsetLeft + 220), dy = py - (c.offsetTop + 52), r = c.dataset.r;
            return [
              t(c, "transform", [[at, `translate(${dx}px, ${dy}px) scale(0.15) rotate(0deg)`, OUT], [at + 1000, `translate(0px, 0px) scale(1) rotate(${r}deg)`]]),
              t(c, "opacity", [[at, 0], [at + 150, 1]]),
            ];
          }),
          ...[...s.querySelectorAll(".story p")].flatMap((p, n) => [
            t(p, "opacity", [[900 + n * 1900, 0, "ease-out"], [1800 + n * 1900, 1]]),
            t(p, "transform", [[900 + n * 1900, "translateY(16px)", OUT], [1900 + n * 1900, "none"]]),
          ]),
        ];
      },
      2(s) { // freeze, silence, one line
        const t = timeline(3000), q = (x) => s.querySelector(x);
        return [
          t(q(".pile"), "opacity", [[0, 1, "ease-in-out"], [1400, 0.2]]),
          t(q(".pile"), "filter", [[0, "blur(0px)", "ease-in-out"], [1400, "blur(2px)"]]),
          t(q(".room"), "opacity", [[0, 1, "ease-in-out"], [1400, 0.3]]),
          t(q(".story"), "opacity", [[0, 1], [700, 0]]),
          t(q(".unread"), "opacity", [[0, 1], [700, 0]]),
          t(q(".hush"), "opacity", [[1000, 0, "ease-out"], [2400, 1]]),
          t(q(".hush p"), "transform", [[1000, "scale(1.04)", OUT], [3000, "none"]]),
        ];
      },
      3(s) { // the falcon slices through the frozen chaos
        const t = timeline(7000), q = (x) => s.querySelector(x), bird = q(".bird");
        const cos = Math.cos(Math.PI * 40 / 180), sin = Math.sin(Math.PI * 40 / 180);
        SOUND.whoosh(1000, 1300);
        return [
          t(q(".hush"), "opacity", [[0, 1], [500, 0]]),
          t(q(".room"), "opacity", [[0, 0.3, "ease-out"], [1600, 0]]),
          t(q(".storm"), "opacity", [[0, 1], [4300, 1], [4500, 0]]),
          t(q(".pile"), "opacity", [[0, 0.2], [900, 0.2, "ease-out"], [1200, 0.95]]),
          t(q(".pile"), "filter", [[900, "blur(2px)"], [1200, "blur(0px)"]]),
          t(q(".d1"), "opacity", [[2700, 0, "ease-out"], [3500, 1]]),
          t(q(".cut"), "transform", [[1000, "rotate(40deg) scaleX(0)", OUT], [1600, "rotate(40deg) scaleX(1)"]]),
          t(q(".cut"), "opacity", [[1000, 0], [1100, 0.9], [2300, 0.9], [3100, 0]]),
          t(q(".speed"), "opacity", [[1000, 0], [1500, 1], [3600, 1], [5000, 0.45]]),
          t(bird, "transform", [[1100, DIVE, OUT], [2900, "none"]]),
          t(bird, "filter", [[1100, "blur(14px)", OUT], [2700, "blur(0px)"]]),
          t(bird, "opacity", [[1100, 0], [1300, 1]]),
          ...[...s.querySelectorAll(".nc")].flatMap((c) => {
            // cards on the falcon's path break first, the rest follow like a shock wave
            const along = (c.offsetLeft + 220 - 325) * cos + (c.offsetTop + 52) * sin, at = 1150 + Math.max(0, Math.min(1, along / 1500)) * 1500;
            const [a, b] = c.querySelectorAll(".h");
            SOUND.tinkle(at);
            return [
              t(a, "transform", [[at, "translate(0px, 0px) rotate(0deg)", OUT], [at + 160, "translate(-22px, -12px) rotate(-4deg)", FALL], [at + 1500, "translate(-60px, 1150px) rotate(-30deg)"]]),
              t(b, "transform", [[at, "translate(0px, 0px) rotate(0deg)", OUT], [at + 160, "translate(22px, 12px) rotate(4deg)", FALL], [at + 1500, "translate(90px, 1200px) rotate(26deg)"]]),
              t(a, "opacity", [[at + 900, 1], [at + 1500, 0]]),
              t(b, "opacity", [[at + 900, 1], [at + 1500, 0]]),
            ];
          }),
          t(q(".d2"), "opacity", [[4300, 0, "ease-out"], [5400, 1]]),
          t(q(".d2"), "transform", [[4300, "translateY(16px)", OUT], [5600, "none"]]),
        ];
      },
    },
    "s-old": {
      0(s) { // the file ritual: every [data-at] appears at its time, typed text reveals, the save dialog comes and goes
        const els = [...s.querySelectorAll("[data-at], [data-out]")];
        const steps = [...new Set([...s.querySelectorAll("[data-at]:not(.o-where)")].map((e) => +e.dataset.at))].sort((a, b) => a - b);
        const t = timeline(+s.querySelector(".o-where").dataset.at + 900), count = s.querySelector(".o-count b"), t0 = performance.now();
        const tick = (now) => {
          if (!film || film.s !== s) return void (count.textContent = String(steps.length));
          count.textContent = String(steps.filter((x) => x <= now - t0).length);
          if (now - t0 < steps[steps.length - 1] + 100) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
        return els.flatMap((e) => {
          const a = +e.dataset.at || 0, out = +e.dataset.out;
          if (out) return [t(e, "opacity", [[a, a ? 0 : 1], [a + 200, 1], [out, 1], [out + 250, 0]])];
          if (e.classList.contains("ty")) return [t(e, "clipPath", [[a, "inset(0 100% 0 0)", "steps(18)"], [a + 420, "inset(0 0% 0 0)"]])];
          return [t(e, "opacity", [[a, 0, "ease-out"], [a + 220, 1]]), t(e, "transform", [[a, e.classList.contains("o-where") ? "rotate(-3deg) scale(1.3)" : "translateY(10px)", OUT], [a + 320, e.classList.contains("o-where") ? "rotate(-3deg) scale(1)" : "none"]])];
        });
      },
    },
    "s-tired": {
      0(s) { // her energy drains while the topics stay question marks
        const t = timeline(7000);
        return [t(s.querySelector(".t-bar i"), "transform", [[400, "scaleX(1)", "ease-in-out"], [1700, "scaleX(0.84)", "ease-in-out"], [3100, "scaleX(0.6)", "ease-in-out"], [4500, "scaleX(0.38)", "ease-in-out"], [6000, "scaleX(0.2)", "ease-in-out"], [7000, "scaleX(0.14)"]])];
      },
    },
    "s-logo": {
      0(s) { // the falcon folds into the pill, becomes the O, the wordmark assembles, one light sweep
        const t = timeline(5600), q = (x) => s.querySelector(x), bird = q(".bird");
        const fold = flip(box(bird), box(q(".b-pill")), box(q(".wm-o")));
        SOUND.sub(2750);
        SOUND.shimmer(4100, 1400);
        return [
          t(bird, "opacity", [[0, 1], [2700, 1], [3000, 0]]),
          t(q(".b-pill"), "opacity", [[500, 0, "ease-out"], [1100, 1]]),
          t(q(".b-fal"), "opacity", [[900, 1, "ease-out"], [1400, 0]]),
          t(bird, "transform", [[1400, "none", INOUT], [2750, fold]]),
          t(q(".wm-o"), "opacity", [[2650, 0], [3000, 1]]),
          ...[...s.querySelectorAll(".wl")].flatMap((l, n) => [
            t(l, "opacity", [[2800 + n * 150, 0, "ease-out"], [3300 + n * 150, 1]]),
            t(l, "transform", [[2800 + n * 150, "translateY(110px)", OUT], [3600 + n * 150, "none"]]),
          ]),
          t(q(".sweep"), "transform", [[4100, "translateX(0px)", INOUT], [5500, "translateX(2900px)"]]),
        ];
      },
    },
    "s-tag": {
      0(s) { // the wordmark rises from its big centred spot; tagline and purpose land
        const t = timeline(3800), q = (x) => s.querySelector(x), wm = q(".wm-mid"), b = box(wm);
        const from = flip(b, b, { x: 280, y: 360.4, w: 1360, h: 359 });
        return [
          t(wm, "transform", [[0, from, INOUT], [1300, "none"]]),
          t(q(".tagline"), "opacity", [[1100, 0, "ease-out"], [1800, 1]]),
          t(q(".tagline"), "transform", [[1100, "translateY(14px) scale(1.06)", OUT], [2100, "none"]]),
          t(q(".purpose"), "opacity", [[2200, 0, "ease-in-out"], [3500, 1]]),
          t(q(".kick"), "opacity", [[2400, 0], [3200, 1]]),
          t(q(".pn"), "opacity", [[2400, 0], [3200, 1]]),
          t(s, "opacity", [[2400, 0], [3200, 1]], { pseudoElement: "::after" }),
        ];
      },
    },
  };
  function filmPlay(s, step) {
    const key = Object.keys(FILMS).find((c) => s.classList.contains(c)), f = key && FILMS[key][step];
    if (!f) return;
    film = { s, a: [] };
    const a = f(s);
    film.a = a;
    Promise.all(a.map((x) => x.finished)).then(() => { if (film && film.a === a) filmStop(); }, () => {});
  }
  function filmStop() {
    if (!film) return;
    film.a.forEach((x) => x.cancel());
    film = null;
  }
  function filmSkip() {
    if (!film || !film.a.some((x) => x.playState === "running")) return false;
    filmStop();
    SOUND.stop();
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
    const plays = !quiet && (moved ? n === i + 1 && b === 0 : b === step + 1);
    const cut = moved && (n > i ? next.hasAttribute("data-cut") : prev.hasAttribute("data-cut"));
    filmStop();
    SOUND.stop();
    if (moved) {
      if (stop) stop();
      stop = null;
      reset(next);
      prev.classList.remove("cur");
      next.classList.add("cur");
      if (animate && !quiet && prev !== next && !cut) wipe(next, prev, n > i ? 1 : -1);
    }
    i = n;
    step = b;
    const run = () => { if (token !== seq) return; apply(next, step); if (moved) enter(next); if (plays) filmPlay(next, step); };
    if (moved && !quiet && !cut) setTimeout(run, 40); else run();
    deck.style.setProperty("--p", (i + 1) / slides.length);
    document.querySelector("#prog i").style.setProperty("--p", (i + 1) / slides.length);
    document.getElementById("prog").hidden = next.hasAttribute("data-bare");
    if (mode === "main") {
      history.replaceState(null, "", "#" + (i + 1) + (step ? "." + step : ""));
      notesPane();
      send({ type: "state", i, step, sound: SOUND.status() });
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
      if (film && (m.i > i || m.step > step) && filmSkip()) return send({ type: "state", i, step, sound: SOUND.status() });
      go([m.i, m.step]);
    }
    if (mode === "main" && m.type === "hello") send({ type: "state", i, step, sound: SOUND.status() });
    if (mode === "embed" && m.type === "show") show(m.i, m.step, false);
    if (mode === "main" && m.type === "mute") { SOUND.toggle(); send({ type: "state", i, step, sound: SOUND.status() }); notesPane(); }
    if (mode === "main" && m.type === "soundcheck") SOUND.check();
    if (mode === "pres" && m.type === "state") { presSound = m.sound || presSound; presenterShow(m.i, m.step); }
  }
  if (bc) bc.onmessage = (e) => receive(e.data);
  addEventListener("message", (e) => receive(e.data));

  /* speaker notes overlay on the main screen */
  const pane = document.getElementById("spk-pane");
  function notesPane() {
    if (pane.hidden) return;
    const s = slides[i];
    pane.innerHTML = `<b>${i + 1} / ${slides.length} · about ${s.dataset.t}s · build ${step} of ${stepsOf(s)} · sound: ${SOUND.status()}</b><br>` + noteHtml(s, step);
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
    else if (k === "f" || k === "F") return void (document.fullscreenElement ? document.exitFullscreen() : root.requestFullscreen()).catch(() => {});
    else if ((k === "p" || k === "P") && mode === "main") { pw = open(location.href.split(/[?#]/)[0] + "?presenter", "okynex-presenter", "width=1440,height=900"); return; }
    else if ((k === "s" || k === "S") && mode === "main") { pane.hidden = !pane.hidden; return notesPane(); }
    else if (k === "m" || k === "M") { if (mode === "pres") return send({ type: "mute" }); SOUND.toggle(); send({ type: "state", i, step, sound: SOUND.status() }); return notesPane(); }
    else if ((k === "t" || k === "T") && mode === "pres") return send({ type: "soundcheck" });
    else return;
    e.preventDefault();
    if (mode === "main" && film && (target[0] > i || target[1] > step) && filmSkip()) return;
    if (mode === "pres") { presenterShow(...target); send({ type: "goto", i: target[0], step: target[1] }); }
    else go(target);
  });
  if (mode === "main") deck.addEventListener("click", () => { if (!filmSkip()) go(nextState(i, step)); });

  /* presenter view: current and next as live previews, notes, timer */
  let presState = [0, 0], frames = [], started = Date.now(), presSound = "unknown";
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
    pv.querySelector(".pv-pos").textContent = `slide ${n + 1} / ${slides.length} · build ${b} of ${stepsOf(s)} · about ${s.dataset.t}s · sound: ${presSound} (M mute, T soundcheck)`;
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
  window.deck = { show, state: () => [i, step], slides, sound: () => SOUND.status() };
})();
