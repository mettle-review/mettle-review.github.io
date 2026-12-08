/* Mettle v5: page behavior. Progressive: the page is complete without it. */
(function () {
  "use strict";

  var reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  var $ = function (s, el) { return (el || document).querySelector(s); };
  var $$ = function (s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); };

  /* ---------------- Signup ----------------
     Same backend as v4. It never fakes success. */
  var SIGNUP_ENDPOINT = "https://formspree.io/f/xdeevgvv";
  $$("[data-signup]").forEach(function (form) {
    var input = $("input[type=email]", form), status = $(".form-status", form), button = $("button", form);
    var say = function (msg, tone) { status.textContent = msg; status.dataset.tone = tone || ""; };
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!input.checkValidity()) {
        input.setAttribute("aria-invalid", "true");
        say("Enter a work email like you@company.com.", "error");
        input.focus();
        return;
      }
      input.removeAttribute("aria-invalid");
      button.disabled = true;
      say("Sending…");
      fetch(SIGNUP_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify({ email: input.value })
      }).then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        say("You're on the list. We'll email you when your spot opens.", "ok");
        form.reset();
      }).catch(function () {
        say("That didn't go through. Try again in a minute.", "error");
      }).then(function () { button.disabled = false; });
    });
  });

  /* ---------------- Navigation ---------------- */
  var nav = $(".nav"), menuBtn = $(".menu-btn");
  function setMenu(open) { nav.classList.toggle("is-open", open); menuBtn.setAttribute("aria-expanded", String(open)); }
  menuBtn.addEventListener("click", function () { setMenu(!nav.classList.contains("is-open")); });
  $$(".nav-links a").forEach(function (a) { a.addEventListener("click", function () { setMenu(false); }); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && nav.classList.contains("is-open")) { setMenu(false); menuBtn.focus(); } });
  // White over the photos, solid once the reader is past them.
  var dark = $$(".warroom, .hero, .cta"), onDark = new Set();
  var navIO = new IntersectionObserver(function (es) {
    es.forEach(function (e) { if (e.isIntersecting) onDark.add(e.target); else onDark.delete(e.target); });
    nav.classList.toggle("is-stuck", onDark.size === 0);
  }, { rootMargin: "-36px 0px -92% 0px" });
  dark.forEach(function (el) { navIO.observe(el); });

  /* ---------------- Copy: the button copies exactly the command the page shows (README.md, "Get started") ---------------- */
  $$("[data-copy]").forEach(function (b) {
    var label = b.textContent, text = document.getElementById(b.dataset.copy).textContent;
    b.addEventListener("click", function () {
      var said = function (msg) { b.textContent = msg; setTimeout(function () { b.textContent = label; }, 1800); };
      if (navigator.clipboard) navigator.clipboard.writeText(text).then(function () { said("Copied"); }, function () { said("Copy failed"); });
      else said("Copy failed");
    });
  });

  /* ---------------- The review: the part on screen lights its note, and the other way round ---------------- */
  var pins = $$("[data-pin]"), notes = $$("[data-note]");
  function light(n) {
    pins.forEach(function (p) { p.classList.toggle("on", p.dataset.pin === n); });
    notes.forEach(function (x) { x.classList.toggle("on", x.dataset.note === n); });
  }
  var pinIO = new IntersectionObserver(function (es) {
    es.forEach(function (e) { if (e.isIntersecting) light(e.target.dataset.pin); });
  }, { rootMargin: "-45% 0px -45% 0px" });
  pins.forEach(function (p) { pinIO.observe(p); });
  notes.forEach(function (x) { ["pointerenter", "focus"].forEach(function (ev) { x.addEventListener(ev, function () { light(x.dataset.note); }); }); });

  /* ---------------- Tabs (WAI-ARIA), used by "Where it runs" ----------------
     Autoplay advances while in view and stops for good once the reader picks a tab. */
  function tabs(list, period, onTick) {
    var ts = $$("[role=tab]", list), cur = 0, stopped = reduce, timer = null, t0 = 0;
    function select(n, focus) {
      cur = n;
      ts.forEach(function (t, k) {
        var on = k === n;
        t.setAttribute("aria-selected", String(on));
        t.tabIndex = on ? 0 : -1;
        document.getElementById(t.getAttribute("aria-controls")).hidden = !on;
      });
      if (focus) ts[n].focus();
      var panel = document.getElementById(ts[n].getAttribute("aria-controls"));
      if (window.gsap && !reduce) gsap.from(panel.children, { autoAlpha: 0, y: 14, duration: .6, stagger: .07, ease: "power3.out" });
      t0 = performance.now();
    }
    function stop() { stopped = true; if (onTick) onTick(ts[cur], 0); }
    ts.forEach(function (t, k) {
      t.addEventListener("click", function () { stop(); select(k); });
      t.addEventListener("keydown", function (e) {
        var n = ts.length, j = null;
        if (e.key === "ArrowRight") j = (k + 1) % n; else if (e.key === "ArrowLeft") j = (k - 1 + n) % n;
        else if (e.key === "Home") j = 0; else if (e.key === "End") j = n - 1;
        if (j !== null) { e.preventDefault(); stop(); select(j, true); }
      });
    });
    if (stopped) return;
    var visible = false;
    new IntersectionObserver(function (es) { visible = es[0].isIntersecting; if (visible) t0 = performance.now(); }, { threshold: .35 }).observe(list.parentNode);
    list.parentNode.addEventListener("pointerenter", function () { t0 = Infinity; });
    list.parentNode.addEventListener("pointerleave", function () { t0 = performance.now(); });
    (function loop(now) {
      if (stopped) return;
      if (visible && t0 !== Infinity) {
        var p = (now - t0) / period;
        if (onTick) onTick(ts[cur], Math.min(p, 1));
        if (p >= 1) { if (onTick) onTick(ts[cur], 0); select((cur + 1) % ts.length); }
      }
      requestAnimationFrame(loop);
    })(performance.now());
  }
  tabs($(".surf-tabs"), 7000, function (t, p) { $(".bar", t).style.setProperty("--t", p); });

  /* ---------------- War room: pin the stage, share scroll progress, load three.js only when near ---------------- */
  var wr = { p: 0 };
  var wrStage = $(".wr-stage"), wrCanvas = $("#room");
  var webgl = (function () { try { var c = document.createElement("canvas"); return !!(window.WebGLRenderingContext && (c.getContext("webgl2") || c.getContext("webgl"))); } catch (e) { return false; } })();
  var mobile = matchMedia("(max-width: 900px)").matches;
  if (webgl) {
    wrStage.classList.add("is-3d");
    var startScene = function () {
      import("./warroom.js")
        .then(function (m) { return m.init({ stage: wrStage, canvas: wrCanvas, mobile: mobile, still: reduce || !window.ScrollTrigger, progress: wr }); })
        .catch(function (err) {
          console.warn("[mettle] War room unavailable, showing the static verdict.", err);
          wrStage.classList.remove("is-3d");
          if (window.ScrollTrigger) ScrollTrigger.getAll().forEach(function (t) { if (t.vars.id === "warroom") t.kill(true); });
          if (window.ScrollTrigger) ScrollTrigger.refresh();
        });
    };
    var io = new IntersectionObserver(function (entries) { if (entries[0].isIntersecting) { io.disconnect(); startScene(); } }, { rootMargin: "500px 0px" });
    io.observe(wrStage);
  } else {
    $(".wr-script-box").open = true;
  }
  if (reduce || !window.ScrollTrigger) $(".wr-script-box").open = true;

  /* ---------------- Motion ---------------- */
  var noise = $(".noise");
  if (!window.gsap || !window.ScrollTrigger) { noise.classList.add("no-pin"); return; }
  gsap.registerPlugin(ScrollTrigger);
  if (window.SplitText) gsap.registerPlugin(SplitText);
  var mm = gsap.matchMedia();

  mm.add({ motion: "(prefers-reduced-motion: no-preference)", still: "(prefers-reduced-motion: reduce)" }, function (ctx) {
    if (ctx.conditions.still) { noise.classList.add("no-pin"); return; }

    /* War room pin: scroll is the playhead (shorter on phones). Created first, because it opens the page and every trigger below measures after its pin. */
    if (wrStage.classList.contains("is-3d")) {
      ScrollTrigger.create({ id: "warroom", trigger: ".wr-pin", start: "top top", end: mobile ? "+=430%" : "+=730%", pin: true, anticipatePin: 1, onUpdate: function (self) { wr.p = self.progress; wrStage.classList.toggle("opened", self.progress > .05); } });
    }
    /* Hero: the copy rises as it arrives, the PR window floats in and drifts slower than the page */
    gsap.from(".hero-copy > *", { autoAlpha: 0, y: 24, duration: 1.1, stagger: .1, ease: "power3.out", scrollTrigger: { trigger: ".hero", start: "top 70%", once: true } });
    gsap.from(".hero-shot", { autoAlpha: 0, y: 60, rotate: 2, duration: 1.4, ease: "power3.out", scrollTrigger: { trigger: ".hero", start: "top 60%", once: true } });
    gsap.to(".hero-shot", { yPercent: -10, ease: "none", scrollTrigger: { trigger: ".hero", start: "top bottom", end: "bottom top", scrub: true } });
    gsap.to(".hero-sky img", { yPercent: 8, ease: "none", scrollTrigger: { trigger: ".hero", start: "top bottom", end: "bottom top", scrub: true } });

    /* Noise: the cards pile up around the question, then clear for the answer */
    var cards = $$(".nc");
    var tl = gsap.timeline({ scrollTrigger: { trigger: ".noise-pin", start: "top top", end: "+=140%", pin: true, scrub: .6, anticipatePin: 1 } });
    tl.from(cards, { autoAlpha: 0, y: 60, scale: .92, duration: 1, stagger: .12, ease: "power2.out" })
      .to({}, { duration: .4 })
      .to("#noise-title", { autoAlpha: 0, y: -20, duration: .6 })
      .to(cards, { autoAlpha: .14, filter: "blur(3px)", scale: .96, duration: .8, stagger: .02 }, "<")
      .fromTo(".noise-answer", { autoAlpha: 0, y: 20 }, { autoAlpha: 1, y: 0, duration: .7 }, "-=.3")
      .to({}, { duration: .3 });

    /* Cut-out product art floats up a little as it arrives */
    $$(".cutout").forEach(function (el) {
      gsap.from(el, { y: 50, autoAlpha: 0, duration: 1.2, ease: "power3.out", scrollTrigger: { trigger: el, start: "top 85%", once: true } });
    });

    /* The check run ticks through its eleven steps as it scrolls past */
    var run = $(".checkrun"), rows = $$(".cr-steps li");
    run.classList.add("live");
    ScrollTrigger.create({ trigger: run, start: "top 70%", end: "bottom 40%", onUpdate: function (self) {
      var k = Math.floor(self.progress * (rows.length + 1));
      rows.forEach(function (row, i) { row.classList.toggle("done", i < k); row.classList.toggle("now", i === k); });
      run.classList.toggle("all", k >= rows.length);
    } });


    /* Headlines: soft line rise */
    if (window.SplitText) {
      $$("[data-split], main .h-xl:not(.noise-answer):not(#noise-title), main .h-lg").forEach(function (el) {
        if (el.closest(".hero")) return;
        SplitText.create(el, {
          type: "lines", mask: "lines", autoSplit: true,
          onSplit: function (self) { return gsap.from(self.lines, { yPercent: 105, duration: 1, stagger: .08, ease: "power4.out", scrollTrigger: { trigger: el, start: "top 88%", once: true } }); }
        });
      });
    }

    /* Body blocks: gentle rise, batched */
    gsap.set("[data-reveal]", { autoAlpha: 0, y: 18 });
    ScrollTrigger.batch("[data-reveal]", { start: "top 90%", once: true, onEnter: function (els) { gsap.to(els, { autoAlpha: 1, y: 0, duration: .8, stagger: .08, ease: "power3.out", overwrite: true }); } });
  });

  // Fonts can shift line positions; re-measure triggers once they settle.
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { ScrollTrigger.refresh(); });
})();
