// Landing page: live counters, the 20-second meter, and the free-storyboard submit.
(function () {
  var LIMITS = { question: 70, teaser: 45, answer: 50, cta: 40 };
  var MAX_SECONDS = 20, WPS = 2.7, LEAD = 0.4, PAUSE = { question: 1.15, teaser: 0.9, answer: 0.9 }, CTA_EXTRA = 1.1;
  var BAD = /[^A-Za-z0-9 .,!?'\-:;()%$&"]/g;
  var EXAMPLES = [
    { still: "poop", question: "Have you ever wondered why your poop smells like shit?", teaser: "The answer may surprise you.", answer: "Poop. It's shit.", cta: "Tag someone who needs this." },
    { still: "phone", question: "Why does your phone always die at one percent?", teaser: "Scientists finally know.", answer: "You were on it.", cta: "Tag someone at one percent." },
    { still: "coffee", question: "Why is your coffee always cold?", teaser: "There is a reason.", answer: "You forgot it.", cta: "Send this to someone with cold coffee." }
  ];


  var $ = function (id) { return document.getElementById(id); };
  var form = $("form"), bar = $("bar"), barI = $("bar-i");

  function words(s) { s = s.trim(); return s ? s.split(/\s+/).length : 0; }
  function estimate(v) {
    var t = LEAD;
    ["question", "teaser", "answer"].forEach(function (k) { if (words(v[k])) t += words(v[k]) / WPS + PAUSE[k]; });
    if (words(v.cta)) t += words(v.cta) / WPS + CTA_EXTRA;
    return t;
  }
  function values() {
    var v = {};
    Object.keys(LIMITS).forEach(function (k) { v[k] = $(k).value; });
    return v;
  }
  function update() {
    var v = values(), any = false;
    Object.keys(LIMITS).forEach(function (k) {
      var n = v[k].trim().length, c = $("c-" + k);
      c.textContent = n + " / " + LIMITS[k];
      c.classList.toggle("over", n > LIMITS[k]);
      if (n) any = true;
    });
    var s = estimate(v), pct = Math.min(100, (s / MAX_SECONDS) * 100);
    barI.style.width = pct + "%";
    bar.classList.toggle("warn", s > 16 && s <= MAX_SECONDS);
    bar.classList.toggle("over", s > MAX_SECONDS);
    $("meter-val").textContent = (any ? (Math.round(s * 10) / 10).toFixed(1) : "0") + " of 20 seconds";
    $("meter-val").classList.toggle("over", s > MAX_SECONDS);
    $("err-all").textContent = s > MAX_SECONDS ? "That is too long for 20 seconds. Shorten a line." : "";
  }

  function showErrors(errors) {
    document.querySelectorAll(".field").forEach(function (f) { f.classList.remove("bad"); f.querySelector(".err").textContent = ""; });
    var first = null;
    Object.keys(errors || {}).forEach(function (k) {
      var msg = errors[k].join(" ");
      if (k === "_all") { $("err-all").textContent = msg; return; }
      var f = document.querySelector('.field[data-f="' + k + '"]');
      if (f) { f.classList.add("bad"); f.querySelector(".err").textContent = msg; first = first || f; }
    });
    if (first) first.querySelector("input").focus();
  }

  function localCheck(v, email) {
    var e = {};
    Object.keys(LIMITS).forEach(function (k) {
      var t = v[k].trim(), m = [];
      if (!t && k !== "teaser") m.push("Required.");
      if (t.length > LIMITS[k]) m.push("Max " + LIMITS[k] + " characters.");
      if (BAD.test(t)) m.push("Use letters, numbers and normal punctuation only.");
      BAD.lastIndex = 0;
      if (/(https?|www\.)/i.test(t)) m.push("No links, please.");
      if (k === "question" && t && t.slice(-1) !== "?") m.push("End the question with a question mark.");
      if (m.length) e[k] = m;
    });
    if (!/^[^@\s]+@[^@\s]+\.[A-Za-z]{2,}$/.test(email.trim())) e.email = ["That email doesn't look right."];
    return e;
  }

  Object.keys(LIMITS).forEach(function (k) { $(k).addEventListener("input", update); });
  update();


  // live preview: the centre phone shows the focused line as a subtitle, like the real reel
  var BEATS = { question: "Question", teaser: "Teaser", answer: "Answer", cta: "Call to action" };
  var beat = "question", live = $("live"), liveSub = $("live-sub"), liveImg = $("live-img");
  function esc(t) { return t.replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function paintLive() {
    if (!live) return;
    var el = $(beat), typed = el.value.trim(), text = typed || el.placeholder;
    live.className = "phone live beat-" + beat + (typed ? "" : " ghost");
    $("live-beat").textContent = BEATS[beat];
    var w = esc(text).split(" "), last = w.pop();
    liveSub.innerHTML = (w.length ? w.join(" ") + " " : "") + "<b>" + last + "</b>";
    document.querySelectorAll(".bt").forEach(function (t) { t.classList.toggle("on", t.getAttribute("data-b") === beat); });
  }
  Object.keys(BEATS).forEach(function (k) {
    $(k).addEventListener("focus", function () { beat = k; paintLive(); });
    $(k).addEventListener("input", function () { beat = k; paintLive(); });
  });
  paintLive();
  document.querySelectorAll(".bt").forEach(function (t) { t.addEventListener("click", function () { $(t.getAttribute("data-b")).focus(); }); });

  document.querySelectorAll(".chip").forEach(function (chip) {
    chip.addEventListener("click", function () {
      var ex = EXAMPLES[+chip.getAttribute("data-ex")];
      Object.keys(LIMITS).forEach(function (k) { $(k).value = ex[k]; });
      if (liveImg) liveImg.src = "assets/still-" + ex.still + ".jpg";
      document.querySelectorAll(".chip").forEach(function (c) { c.setAttribute("aria-pressed", c === chip ? "true" : "false"); });
      beat = "question"; update(); paintLive();
      $("email").focus({ preventScroll: window.innerWidth > 900 });
    });
  });

  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    var v = values(), email = $("email").value;
    var errs = localCheck(v, email);
    if (Object.keys(errs).length) { showErrors(errs); return; }
    if (estimate(v) > MAX_SECONDS) { showErrors({ _all: ["That is too long for 20 seconds. Shorten a line."] }); return; }
    showErrors({});
    var btn = $("go"); btn.disabled = true; btn.textContent = "Starting...";
    var api = (window.FACTORY && window.FACTORY.api) || "";
    if (!api) { btn.disabled = false; btn.textContent = "Create video"; $("err-all").textContent = "Demo mode: the backend isn't connected yet."; return; }
    var body = Object.assign({}, v, { email: email, feature_ok: false, handle: "" });
    fetch(api + "/api/create", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (d.errors) { showErrors(d.errors); btn.disabled = false; btn.textContent = "Create video"; return; }
        location.href = "video.html?t=" + encodeURIComponent(d.token);
      })
      .catch(function () { btn.disabled = false; btn.textContent = "Create video"; $("err-all").textContent = "Couldn't reach the factory. Try again in a minute."; });
  });

  // sample reels: muted autoplay, tap to hear one at a time
  var phones = Array.prototype.slice.call(document.querySelectorAll(".phone")).filter(function (p) { return p.querySelector(".sound"); });
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  phones.forEach(function (ph) {
    var vid = ph.querySelector("video"), btn = ph.querySelector(".sound");
    if (reduce) { vid.removeAttribute("autoplay"); vid.pause(); vid.controls = true; }
    btn.addEventListener("click", function () {
      var turnOn = vid.muted;
      phones.forEach(function (o) { var v = o.querySelector("video"), b = o.querySelector(".sound"); v.muted = true; b.textContent = "Sound on"; b.setAttribute("aria-pressed", "false"); });
      if (turnOn) { vid.muted = false; vid.currentTime = 0; vid.play(); btn.textContent = "Sound off"; btn.setAttribute("aria-pressed", "true"); }
    });
  });

  function toForm(e) { e.preventDefault(); ($("make") || form).scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" }); setTimeout(function () { $("question").focus({ preventScroll: true }); }, reduce ? 0 : 450); }
  $("up").addEventListener("click", toForm);
  if ($("start")) $("start").addEventListener("click", toForm);
  if ($("pricego")) $("pricego").addEventListener("click", toForm);
  if ($("navgo")) $("navgo").addEventListener("click", toForm);

  // phone: a sticky "Create video" bar while the form and the closing panel are off screen
  var dock = $("dock");
  if (dock && "IntersectionObserver" in window) {
    $("dock-go").addEventListener("click", toForm);
    var seen = new Map();
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { seen.set(e.target, e.isIntersecting); });
      var anyVisible = false; seen.forEach(function (v) { if (v) anyVisible = true; });
      dock.hidden = anyVisible;
    }, { threshold: 0.05 });
    [form, document.querySelector(".fc-panel"), document.querySelector("footer")].forEach(function (el) { if (el) io.observe(el); });
  }
})();
