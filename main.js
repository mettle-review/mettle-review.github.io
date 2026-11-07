/* Mettle: page behavior.
   Everything here is progressive: the page is complete without it. */
(function () {
  "use strict";

  var root = document.documentElement;
  var reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  var $ = function (s, el) { return (el || document).querySelector(s); };
  var $$ = function (s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); };

  /* ---------------- Signup ----------------
     Set this to your form backend (Formspree, Tally, your own API) before launch.
     Until it is set, the form says plainly that signup isn't connected. It never fakes success. */
  var SIGNUP_ENDPOINT = "https://formspree.io/f/xdeevgvv";

  $$("[data-signup]").forEach(function (form) {
    var input = $("input[type=email]", form);
    var status = $(".form-status", form);
    var button = $("button", form);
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
      if (!SIGNUP_ENDPOINT) {
        say("Signup isn't connected yet. Your email was not sent.", "error");
        console.warn("[mettle] SIGNUP_ENDPOINT is empty in main.js; connect a form backend before launch.");
        return;
      }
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
  new IntersectionObserver(function (entries) { nav.classList.toggle("is-stuck", !entries[0].isIntersecting); })
    .observe($(".hero h1"));

  /* ---------------- Verdict cards: tap/click/keyboard to expand ---------------- */
  $$(".vcard button").forEach(function (b) {
    b.addEventListener("click", function () {
      var open = b.getAttribute("aria-expanded") !== "true";
      b.setAttribute("aria-expanded", String(open));
      b.parentNode.classList.toggle("open", open);
    });
  });

  /* ---------------- Evidence tabs (WAI-ARIA tabs pattern) ---------------- */
  var tabs = $$(".ev-tabs [role=tab]");
  function selectTab(t, focus) {
    tabs.forEach(function (x) {
      var on = x === t;
      x.setAttribute("aria-selected", String(on));
      x.tabIndex = on ? 0 : -1;
      document.getElementById(x.getAttribute("aria-controls")).hidden = !on;
    });
    if (focus) t.focus();
    if (window.gsap && !reduce) gsap.from("#" + t.getAttribute("aria-controls") + " .ev-q li", { autoAlpha: 0, y: 6, duration: .35, stagger: .06, ease: "power2.out" });
  }
  tabs.forEach(function (t, i) {
    t.addEventListener("click", function () { selectTab(t); });
    t.addEventListener("keydown", function (e) {
      var k = e.key, n = tabs.length, j = null;
      if (k === "ArrowRight") j = (i + 1) % n; else if (k === "ArrowLeft") j = (i - 1 + n) % n;
      else if (k === "Home") j = 0; else if (k === "End") j = n - 1;
      if (j !== null) { e.preventDefault(); selectTab(tabs[j], true); }
    });
  });

  /* ---------------- War room: pin the stage, share scroll progress, load three.js only when near ----------------
     The pin is created up front (not when the 3D arrives) so the page length never jumps under the reader. */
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
  if (!window.gsap || !window.ScrollTrigger) { root.classList.remove("anim"); $$(".pipeline li").forEach(function (li) { li.classList.add("on"); }); return; }
  window.__srMotion = true;
  gsap.registerPlugin(ScrollTrigger);
  if (window.SplitText) gsap.registerPlugin(SplitText);

  var steps = $$(".pipeline li");
  var mm = gsap.matchMedia();

  mm.add({ motion: "(prefers-reduced-motion: no-preference)", still: "(prefers-reduced-motion: reduce)", desktop: "(min-width: 901px) and (pointer: fine)" }, function (ctx) {
    var c = ctx.conditions;
    if (c.still) {
      root.classList.remove("anim");
      steps.forEach(function (li) { li.classList.add("on"); });
      return;
    }

    /* War room pin: scroll is the playhead (shorter on phones). */
    if (wrStage.classList.contains("is-3d")) {
      ScrollTrigger.create({ id: "warroom", trigger: ".wr-pin", start: "top top", end: mobile ? "+=330%" : "+=560%", pin: true, anticipatePin: 1, onUpdate: function (self) { wr.p = self.progress; } });
    }

    /* Hero: object lands, diff appears, the run logs, tests report, verdict lands last. */
    var scene = $(".spec-scene");
    var diffLines = $$(".diff span"), termLines = $$(".term span");
    gsap.set([".spec-scene .pane", ".review-head .pill", diffLines, termLines], { visibility: "visible" });
    root.classList.remove("anim");
    var counter = { n: 0 }, countEl = $("[data-count]");
    var hero = gsap.timeline({ delay: .2, defaults: { ease: "power3.out" } });
    hero.from(".spec-scene .pane", { autoAlpha: 0, y: 36, duration: 1, stagger: .12 })
        .from(diffLines, { clipPath: "inset(0 100% 0 0)", duration: .45, stagger: .14, ease: "power2.inOut" }, .55)
        .from(termLines[0], { clipPath: "inset(0 100% 0 0)", duration: .5, ease: "steps(22)" }, 1.15)
        .from(termLines[1], { autoAlpha: 0, duration: .2 }, 1.7)
        .to(counter, { n: 412, duration: .7, ease: "power2.out", onUpdate: function () { countEl.textContent = Math.round(counter.n); } }, 1.7)
        .from(termLines[2], { clipPath: "inset(0 100% 0 0)", duration: .5, ease: "steps(34)" }, 2.1)
        .from(termLines[3], { autoAlpha: 0, x: -6, duration: .3 }, 2.65)
        .from(".review-head .pill", { autoAlpha: 0, scale: .9, duration: .45 }, 2.95)
        .to(".live", { color: "#B9C4BF", duration: .3, onComplete: function () { $(".live").textContent = "done"; } }, 2.95);

    if (c.desktop) {
      gsap.set(scene, { "--rx": "6deg", "--ry": "-12deg" });
      var rx = gsap.quickTo(scene, "--rx", { duration: .8, ease: "power3.out", unit: "deg" });
      var ry = gsap.quickTo(scene, "--ry", { duration: .8, ease: "power3.out", unit: "deg" });
      var onMove = function (e) { rx(6 - (e.clientY / innerHeight - .5) * 6); ry(-12 + (e.clientX / innerWidth - .5) * 8); };
      $(".hero").addEventListener("pointermove", onMove);
      ctx.add(function () { return function () { $(".hero").removeEventListener("pointermove", onMove); }; });
    }

    /* Headlines: line mask reveal */
    if (window.SplitText) {
      $$("[data-split]").forEach(function (el) {
        SplitText.create(el, {
          type: "lines", mask: "lines", autoSplit: true,
          onSplit: function (self) {
            return gsap.from(self.lines, { yPercent: 110, duration: .9, stagger: .08, ease: "power4.out", scrollTrigger: { trigger: el, start: "top 86%", once: true } });
          }
        });
      });
    }

    /* Body blocks: gentle rise, batched so neighbours arrive as one wave */
    gsap.set("[data-reveal]", { autoAlpha: 0, y: 18 });
    ScrollTrigger.batch("[data-reveal]", {
      start: "top 90%", once: true,
      onEnter: function (els) { gsap.to(els, { autoAlpha: 1, y: 0, duration: .8, stagger: .08, ease: "power3.out", overwrite: true }); }
    });

    /* Pipeline rail fills with scroll; step numbers darken as it passes */
    gsap.fromTo(".pipeline", { "--p": 0 }, { "--p": 1, ease: "none", scrollTrigger: { trigger: ".pipeline", start: "top 60%", end: "bottom 60%", scrub: .4 } });
    steps.forEach(function (li) { ScrollTrigger.create({ trigger: li, start: "top 62%", end: "bottom 62%", toggleClass: "on" }); });

    /* Learning: the conversation plays out once */
    var msgs = $$(".thread .msg");
    gsap.timeline({ scrollTrigger: { trigger: ".thread", start: "top 75%", once: true }, defaults: { ease: "power3.out" } })
      .from(msgs, { autoAlpha: 0, y: 14, duration: .6, stagger: .55 })
      .from(".lesson", { clipPath: "inset(0 0 100% 0)", duration: .6 }, "-=.1")
      .from(".thread-state", { autoAlpha: 0, scale: .85, duration: .35 }, "-=.15");

    /* Before/after: the LGTM chips stack up, then the questions get asked */
    gsap.from(".side-before .mini > *", { autoAlpha: 0, y: 8, duration: .4, stagger: .15, scrollTrigger: { trigger: ".split", start: "top 75%", once: true } });
    gsap.from(".side-after .mini > *", { autoAlpha: 0, y: 8, duration: .4, stagger: .15, delay: .5, scrollTrigger: { trigger: ".split", start: "top 75%", once: true } });
  });

  // Fonts can shift line positions; re-measure triggers once they settle.
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { ScrollTrigger.refresh(); });
})();
