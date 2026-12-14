// Private video page: Preview -> pay -> render -> download and fixes. One layout: a big centered video.
(function () {
  var api = (window.FACTORY && window.FACTORY.api) || "";
  var token = new URLSearchParams(location.search).get("t") || "";
  var app = document.getElementById("app");
  var last = null, timer = null;

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function get(path) { return fetch(api + path).then(function (r) { return r.json(); }); }
  function post(path, body) {
    return fetch(api + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}) }).then(function (r) { return r.json(); });
  }
  var $ = function (id) { return document.getElementById(id); };
  // owner-only paywall skip: open the page once with &owner to save your admin password on this browser
  var OWNER_Q = /[?&]owner\b/.test(location.search);
  function ownerKey() { try { return localStorage.getItem("sf_ak") || ""; } catch (e) { return ""; } }
  function secs(n) { n = Math.max(0, Math.round(n || 0)); return n >= 60 ? Math.ceil(n / 60) + " min" : n + " s"; }

  var BEAT_LINE = { question: "question", tease: "teaser", answer: "answer", punch: "answer", black_cta: "cta" };

  function stepsHtml(cur) {
    var names = ["Write", "Preview", "Get video"];
    return '<ol class="cr-steps" aria-label="Steps">' + names.map(function (n, i) {
      var k = i + 1, done = k < cur;
      return '<li class="' + (done ? "done" : k === cur ? "on" : "") + '"' + (k === cur ? ' aria-current="step"' : "") + ">" + (done ? "✓ " : "") + n + "</li>";
    }).join("") + "</ol>";
  }

  // a video-shaped placeholder while the preview or the full video is being made
  // waiting lines, swapped every few seconds so nobody stares at a bar
  var QUIPS = {
    preview: ["Teaching George to say your question with a straight face", "Plunging the creative pipes", "Consulting three scientists. Two said no",
      "Drawing the man. He's not thrilled", "Locating the punchline. It was in the toilet", "Asking the poop for comment",
      "Ironing the subtitles", "Making it look like we tried", "Peer review: the poop approved"],
    render: ["Animating every single eyebrow raise", "George is doing take 47", "Adding the science sparkle", "Flushing out the bad frames",
      "Zooming in on the important stuff", "Polishing the poop", "Rendering at full stupidity", "Rolling the grain. Artisanal grain",
      "Packing your MP4 in a little box", "Almost there. Don't flush yet"]
  };
  var quipKind = "preview", quipI = 0, quipTimer = null;
  function quipTick() {
    var el = document.getElementById("cr-quip"); if (!el) { clearInterval(quipTimer); quipTimer = null; return; }
    var list = QUIPS[quipKind]; quipI = (quipI + 1) % list.length;
    el.classList.remove("in"); void el.offsetWidth; el.textContent = list[quipI] + "..."; el.classList.add("in");
  }
  var POOP = '<svg class="cr-poop" viewBox="0 -30 120 140" aria-hidden="true"><g class="cr-stink"><path d="M34 -4c-6-8 6-12 0-20"/><path d="M60 -10c-6-8 6-12 0-20"/><path d="M86 -4c-6-8 6-12 0-20"/></g>' +
    '<g class="cr-body"><ellipse cx="60" cy="104" rx="42" ry="5" fill="#000" opacity=".25"/><path d="M60 6c8 6 4 14-2 18 14 2 22 10 22 18 14 3 24 12 24 24 0 18-18 30-44 30S16 84 16 66c0-12 10-21 24-24 0-8 8-16 22-18-8-4-8-12-2-18z" fill="#7C4B2B"/>' +
    '<path d="M32 70c4-14 20-14 26-8" stroke="#9A6137" stroke-width="5" fill="none" stroke-linecap="round" opacity=".7"/>' +
    '<circle cx="46" cy="72" r="9" fill="#fff"/><circle cx="76" cy="72" r="9" fill="#fff"/><circle class="cr-eye" cx="48" cy="75" r="4.2" fill="#2B1B12"/><circle class="cr-eye" cx="78" cy="75" r="4.2" fill="#2B1B12"/>' +
    '<path d="M35 66h22M65 66h22" stroke="#4F2E19" stroke-width="4" stroke-linecap="round"/><ellipse cx="34" cy="86" rx="6" ry="3.5" fill="#E08068" opacity=".7"/><ellipse cx="88" cy="86" rx="6" ry="3.5" fill="#E08068" opacity=".7"/>' +
    '<path d="M52 90q8 4 16 0" stroke="#4F2E19" stroke-width="3" fill="none" stroke-linecap="round"/></g></svg>';

  // Preview wait (~85 s): a bar that keeps moving with a real %, plus the steps ticking off (ruthi 2026-12-14).
  // The % is time-based from when they pressed Generate; it slows down near the end and never hits 100 early.
  var PREVIEW_SECS = 90, t0Key = "sf_t0_" + token;
  function startedAt() {
    try { var t = +sessionStorage.getItem(t0Key); if (!t) { t = Date.now(); sessionStorage.setItem(t0Key, t); } return t; } catch (e) { return Date.now(); }
  }
  function previewPct() {
    var x = (Date.now() - startedAt()) / 1000 / PREVIEW_SECS;
    return Math.min(97, Math.round(x < 0.8 ? x * 100 : 80 + 17 * (1 - Math.exp(-(x - 0.8) * 3))));
  }
  var pctTimer = null;
  function pctTick() {
    var n = $("cr-pct"), b = $("cr-pbar");
    if (!n && !b) { clearInterval(pctTimer); pctTimer = null; return; }
    var v = previewPct(); if (n) n.textContent = v + "%"; if (b) b.style.width = v + "%";
  }
  function previewSteps(j) {
    // 0 writing the plan (George records at the same time), 1 drawing, 2 animating
    var at = j.animating ? 3 : (j.status === "storyboard_ready" ? 2 : 0);
    var names = ["Writing your plan", "Recording George", "Drawing your scenes", "Animating the opening"];
    return '<ul class="cr-psteps">' + names.map(function (n, i) {
      var cls = at === 0 ? (i < 2 ? "on" : "") : i < at ? "done" : i === at ? "on" : "";
      return '<li class="' + cls + '">' + (cls === "done" ? "✓" : cls === "on" ? "<i></i>" : "○") + " " + n + "</li>";
    }).join("") + "</ul>";
  }
  function previewBarHtml(j) {
    return '<div class="cr-pwait"><div class="cr-pwait-top"><span>' + esc((j.progress && j.progress.label) || "Starting") + '</span><b id="cr-pct">' + previewPct() + "%</b></div>" +
      '<div class="cr-pwait-bar"><i id="cr-pbar" style="width:' + previewPct() + '%"></i></div>' + previewSteps(j) + "</div>";
  }

  var PENCIL = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z" fill="#F4C451" stroke="#19243B" stroke-width="2" stroke-linejoin="round"/><path d="M13 7l4 4" stroke="#19243B" stroke-width="2"/></svg>';
  // quick starts for the edit box: tap one and it begins the sentence for them
  var EDIT_CHIPS = [["New words", "Change the words to: "], ["Funnier punchline", "Make the punchline funnier. "], ["Different place", "Put him in a "], ["Add something", "Add a "], ["Slower voice", "George should say it slower. "]];

  function placeholderHtml(title, p, kind) {
    p = p || {};
    var pct = typeof p.pct === "number" ? p.pct : null;
    if (kind !== quipKind) { quipKind = kind; quipI = 0; }
    return '<div class="cr-stage' + (kind === "preview" ? " cr-compact" : "") + '" role="status" aria-live="polite"><div class="cr-ph"><div class="cr-ph-in">' + POOP + "<b>" + esc(title) + "</b>" +
      '<p class="cr-quip in" id="cr-quip">' + esc(QUIPS[kind][quipI]) + "...</p>" +
      (kind === "preview" ? "</div></div></div>" :   // the preview has its own % bar and steps under the stage
      "<span>" + esc(p.label || "Starting") + (p.eta_s ? " · about " + secs(p.eta_s) : "") + "</span></div>" +
      '<div class="cr-ph-bar' + (pct == null ? " indet" : "") + '"><i' + (pct != null ? ' style="width:' + Math.max(4, pct) + '%"' : "") + "></i></div></div></div>");
  }

  function storyboardHtml(j, open) {
    var cards = (j.storyboard && j.storyboard.cards) || [];
    return '<details class="cr-sb"' + (open ? " open" : "") + "><summary>View full storyboard</summary><ol>" + cards.map(function (c, i) {
      var line = (j.script && j.script[BEAT_LINE[c.beat]]) || "";
      var pic = c.beat === "black_cta" ? "Black end card" : c.picture;
      return "<li><b>" + (i + 1) + "</b><span>" + (line ? "<q>" + esc(line) + "</q>" : "") + '<span class="pic">' + esc(pic) + "</span></span></li>";
    }).join("") + "</ol></details>";
  }

  function linesHtml(j, pre) {
    return [["question", "Question"], ["teaser", "Teaser · optional"], ["answer", "Punchline"], ["cta", "End card"]].map(function (r) {
      return '<label class="cr-ln"><span>' + r[1] + '</span><input type="text" id="' + pre + r[0] + '" maxlength="120" value="' + esc((j.script || {})[r[0]] || "") + '"></label>';
    }).join("");
  }
  function editSheetHtml(j, free) {
    return '<dialog class="cr-sheet" id="ed-sheet" aria-labelledby="ed-h"><div class="cr-sheet-in"><h2 id="ed-h">Edit script</h2>' +
      '<div class="cr-lines">' + linesHtml(j, "ed-") + "</div>" +
      '<p class="err" id="ed-err" role="alert"></p><button class="cr-cta" id="ed-go" type="button">Remake preview</button>' +
      '<p class="cr-fine">' + free + " free change" + (free === 1 ? "" : "s") + ' left</p><button class="cr-link" id="ed-x" type="button">Cancel</button></div></dialog>';
  }

  function previewHtml(j) {
    var free = Math.max(0, j.sb_changes_left || 0);
    var first = ((j.storyboard && j.storyboard.cards) || [])[0];
    var anim = !!j.animating;
    // ruthi 2026-12-14: it must be obvious this is a preview, and the sketch must never pass for the video
    var tag = '<span class="cr-tag' + (j.preview && !anim ? "" : " sketch") + '">' + (j.preview && !anim ? "Preview · opening only" : "Rough sketch · not the video") + "</span>";
    var stage = j.preview
      ? '<div class="cr-stage cr-pv">' + tag + '<video id="pv-v" controls playsinline preload="auto" src="' + api + "/api/job/" + token + "/preview/" + j.preview + '"></video>' +
        '<div class="cr-pv-end" id="pv-end" hidden><b>That was the preview.</b><span>The full video plays your whole script, ends on your end card, and has no preview label.</span><button class="cr-link" id="pv-again" type="button">Watch again</button></div></div>'
      : '<div class="cr-stage cr-pv">' + tag + (first && first.sketch ? first.sketch : "") + "</div>";
    if (anim) free = 0;   // edits wait until the real animation is in
    return "<h1>Your free preview</h1>" +
      '<p class="cr-pv-sub">' + (anim ? "Rough sketch only, it is not what your video looks like. The real animated preview replaces it in about a minute." : "The first few seconds of your reel. Pay to get the whole thing.") + "</p>" +
      (j.message ? '<p class="notice">' + esc(j.message) + "</p>" : "") +
      (anim ? previewBarHtml(j) : "") + stage +
      '<div class="cr-actions"><button class="vp-edit" id="pv-chg" type="button"' + (free ? "" : " disabled") + ">" + PENCIL + "<span>Edit video</span>" +
        '<small>' + (free ? free + " free change" + (free === 1 ? "" : "s") : "No free changes left") + "</small></button></div>" +
      (OWNER_Q && !ownerKey() ? '<div class="cr-sb" style="padding:16px;margin-top:16px"><label for="ak" style="font-weight:800">Owner password (skips payment here)</label>' +
        '<input type="password" id="ak" autocomplete="current-password" style="width:100%;margin:8px 0"><button class="cr-sec" id="ak-go" type="button">Save</button></div>' : "") +
      '<div class="cr-buy"><button class="cr-cta" id="get" type="button"' + (anim ? " disabled" : "") + ">" + (anim ? "Finishing your preview..." : "Generate full video · $" + (j.price || 3)) + "</button>" +
      '<p class="err" id="pay-err" role="alert"></p></div>' +
      // one box for every change, in their own words (ruthi 2026-12-14)
      (free ? '<dialog class="cr-sheet vp-sheet" id="chg-sheet" aria-labelledby="chg-h"><div class="cr-sheet-in">' +
        '<div class="vp-sh-top"><h2 id="chg-h">Edit video</h2><span class="vp-left">' + free + " free change" + (free === 1 ? "" : "s") + ' left</span>' +
        '<button class="vp-x" id="chg-x" type="button" aria-label="Close">&times;</button></div>' +
        '<label for="chg" class="vp-ask">What should we change?</label>' +
        '<div class="vp-chips" role="group" aria-label="Ideas">' + EDIT_CHIPS.map(function (c, i) { return '<button type="button" class="vp-chip" data-chip="' + i + '">' + esc(c[0]) + "</button>"; }).join("") + "</div>" +
        '<textarea id="chg" maxlength="400" placeholder="Say it like you\'d text a friend. For example: make the punchline funnier, put him in a kitchen."></textarea>' +
        '<p class="err" id="chg-err" role="alert"></p><button class="vp-go" id="chg-go" type="button">Remake my preview</button>' +
        '<p class="vp-note">Takes about a minute. Uses 1 free change.</p></div></dialog>' : "");
  }

  function doneHtml(j) {
    var v = j.versions[j.versions.length - 1];
    var src = api + "/api/job/" + token + "/video/" + v.n;
    var h = "<h1>Your shitty video is ready.</h1>" + (j.message ? '<p class="notice">' + esc(j.message) + "</p>" : "") +
      '<div class="cr-stage"><video controls playsinline preload="metadata" src="' + src + '"></video></div>' +
      '<div style="margin-top:18px"><a class="cr-cta" href="' + src + '?download=1" download>Download video</a></div>' +
      (j.fixes_left > 0
        ? '<div class="cr-actions"><button class="cr-sec" type="button" data-fix="visual">Change visual</button><button class="cr-sec" type="button" data-fix="script">Edit script</button></div>' +
          '<p class="cr-left">' + j.fixes_left + " revision" + (j.fixes_left === 1 ? "" : "s") + " left, included</p>"
        : '<p class="cr-left">You used both revisions.</p>') +
      '<p style="text-align:center;margin:6px 0 0"><a class="cr-link" href="./">Create another</a></p>' +
      (j.fixes_left > 0 ? '<dialog class="cr-sheet" id="fix-sheet" aria-labelledby="fix-h"><div class="cr-sheet-in"><h2 id="fix-h">Change visual</h2>' +
        '<div id="fix-lines" class="cr-lines" hidden>' + [["question", "Question", 70], ["teaser", "Teaser", 70], ["answer", "Punchline", 70], ["cta", "End card", 70]].map(function (r) {
          return '<label class="cr-ln"><span>' + r[1] + '</span><input type="text" id="fl-' + r[0] + '" maxlength="' + r[2] + '" value="' + esc((j.script || {})[r[0]] || "") + '"></label>';
        }).join("") + "</div>" +
        '<label for="fix" class="cr-fine" id="fix-hint" style="text-align:left"></label>' +
        '<textarea id="fix" maxlength="280"></textarea><p class="err" id="fix-err" role="alert"></p>' +
        '<button class="cr-cta" id="fix-go" type="button">Remake my video</button><p class="cr-fine">Uses 1 of your ' + j.fixes_left + ' revisions</p>' +
        '<button class="cr-link" id="fix-x" type="button">Cancel</button></div></dialog>' : "");
    return h;
  }

  function render(j) {
    var h = "", st = j.status;
    // no sketch on screen (ruthi 2026-12-14): keep the loading card until the real animated preview is in
    if (st === "storyboarding" || (st === "storyboard_ready" && (j.drawing || j.animating || !j.preview))) {
      h += "<h1>Your shit is taking shape.</h1>" + placeholderHtml("Making your free preview", j.progress || { label: "Writing the plan" }, "preview") + previewBarHtml(j);
    } else if (st === "storyboard_ready") {
      h += previewHtml(j);
    } else if (st === "rendering") {
      h += "<h1>Making your full video.</h1>" + placeholderHtml("Paid, on its way", j.progress, "render");
    } else if (st === "done") {
      h += doneHtml(j);
    } else if (st === "too_long") {
      h += "<h1>A bit too long</h1><p class=\"notice bad\">" + esc(j.message) + '</p><div class="cr-actions"><button class="cr-sec" id="pv-edit" type="button">Edit script</button></div>' + editSheetHtml(j, Math.max(0, j.sb_changes_left || 0));
    } else if (st === "failed") {
      h += "<h1>We couldn't finish this one</h1><p class=\"notice bad\">" + esc(j.message) + '</p><p><a class="cr-sec" href="./">Start a new one</a></p>';
    } else {
      h += "<h1>We can't make this one</h1><p class=\"notice bad\">" + esc(j.message || "Try a different joke.") + '</p><p><a class="cr-sec" href="./">Start a new one</a></p>';
    }
    try { if (j.script) sessionStorage.setItem("sf_edit", JSON.stringify(j.script)); } catch (e) {}
    var step = { storyboarding: 2, storyboard_ready: 2, rendering: 3, done: 4 }[st];
    app.innerHTML = (step ? stepsHtml(step) : "") + h;
    if (document.getElementById("cr-quip") && !quipTimer) quipTimer = setInterval(quipTick, 2800);
    if ($("cr-pct") && !pctTimer) pctTimer = setInterval(pctTick, 500);
    if (st === "storyboard_ready" && !j.drawing && !j.animating) { try { sessionStorage.removeItem(t0Key); } catch (e) {} }
    wire(j);
  }

  function sheet(id) {
    var d = $(id); if (!d) return null;
    var open = function () { if (d.showModal) d.showModal(); else d.setAttribute("open", ""); };
    var close = function () { if (d.close) d.close(); else d.removeAttribute("open"); };
    d.addEventListener("click", function (e) { if (e.target === d) close(); });
    return { open: open, close: close };
  }

  function checkout(btn) {
    var label = btn.textContent;
    btn.disabled = true; btn.textContent = "Opening checkout...";
    post("/api/job/" + token + "/checkout").then(function (d) {
      if (d.url) { location.href = d.url; return; }
      btn.disabled = false; btn.textContent = label; $("pay-err").textContent = d.error || "Checkout isn't available right now.";
    }).catch(function () { btn.disabled = false; btn.textContent = label; $("pay-err").textContent = "Couldn't reach the factory. Try again."; });
  }

  function wire(j) {
    var pv = $("pv-v"), pend = $("pv-end");
    if (pv && pend) {
      pv.onended = function () { pend.hidden = false; };
      pv.onplay = function () { pend.hidden = true; };
      $("pv-again").onclick = function () { pend.hidden = true; pv.currentTime = 0; pv.play().catch(function () {}); };
    }
    var es = sheet("ed-sheet");
    if (es && $("pv-edit")) {
      $("pv-edit").onclick = function () { es.open(); $("ed-question").focus(); };
      $("ed-x").onclick = es.close;
      $("ed-go").onclick = function () {
        var b = $("ed-go"), err = $("ed-err"), body = {};
        ["question", "teaser", "answer", "cta"].forEach(function (k) { body[k] = $("ed-" + k).value.trim(); });
        b.disabled = true; b.textContent = "Sending..."; err.textContent = "";
        fetch(api + "/api/job/" + token + "/script", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
          .then(function (r) { return r.json(); }).then(function (d) {
            b.disabled = false; b.textContent = "Remake preview";
            if (d.errors) {
              var e = d.errors, names = { question: "Question", teaser: "Teaser", answer: "Punchline", cta: "End card" };
              err.textContent = Array.isArray(e) ? e.join(" ") : Object.keys(e).map(function (k) { return (names[k] ? names[k] + ": " : "") + e[k].join(" "); }).join(" ");
              return;
            }
            es.close(); poll(true);
          }).catch(function () { b.disabled = false; b.textContent = "Remake preview"; err.textContent = "Couldn't reach the factory. Try again."; });
      };
    }
    var cs = sheet("chg-sheet");
    if (cs && $("pv-chg")) {
      $("pv-chg").onclick = function () { cs.open(); $("chg").focus(); };
      $("chg-x").onclick = cs.close;
      document.querySelectorAll(".vp-chip").forEach(function (b) {
        b.onclick = function () {
          var t = $("chg"), add = EDIT_CHIPS[+b.getAttribute("data-chip")][1];
          t.value = (t.value.trim() ? t.value.trim() + " " : "") + add; t.focus(); t.setSelectionRange(t.value.length, t.value.length);
        };
      });
    }
    var akg = $("ak-go");
    if (akg) akg.onclick = function () { try { localStorage.setItem("sf_ak", $("ak").value.trim()); } catch (e) {} render(j); };
    var g = $("get");
    if (g && g.disabled) {
      // waiting for the real animation
    } else if (g && ownerKey()) {
      g.textContent = "Create full video (owner, free)";
      g.onclick = function () {
        g.disabled = true;
        fetch(api + "/api/admin/job/" + token + "/free", { method: "POST", headers: { "Content-Type": "application/json", "X-Admin-Key": ownerKey() }, body: "{}" })
          .then(function (r) { return r.json().then(function (d) { return [r.status, d]; }); })
          .then(function (x) {
            g.disabled = false;
            if (x[0] === 403) { try { localStorage.removeItem("sf_ak"); } catch (e) {} $("pay-err").textContent = "Wrong owner password. Open the page with &owner to enter it again."; return; }
            if (x[1].error) { $("pay-err").textContent = x[1].error; return; }
            poll(true);
          }).catch(function () { g.disabled = false; });
      };
    } else if (g) {
      g.onclick = function () { checkout(g); };   // straight to checkout: price and terms are on the button
    }
    function ask(btnId, areaId, errId, path) {
      var b = $(btnId); if (!b) return;
      b.onclick = function () {
        var t = $(areaId).value.trim(), err = $(errId);
        if (!t) { err.textContent = "Write what should change."; return; }
        b.disabled = true; err.textContent = "";
        post(path, { text: t }).then(function (d) {
          b.disabled = false;
          if (d.errors) { err.textContent = d.errors.join(" "); return; }
          if (cs) cs.close();
          poll(true);
        }).catch(function () { b.disabled = false; err.textContent = "Couldn't reach the factory. Try again."; });
      };
    }
    ask("chg-go", "chg", "chg-err", "/api/job/" + token + "/change");
    var fs = sheet("fix-sheet"), fixMode = "visual";
    var FIX = {
      visual: ["Change visual", "Say what to change in the picture. We remake the video.", "Make the toilet bigger and put a cat on the sofa."],
      script: ["Edit script", "Anything about how George says it? (optional)", "Say the punchline slower."]
    };
    document.querySelectorAll("[data-fix]").forEach(function (b) {
      b.onclick = function () {
        fixMode = b.getAttribute("data-fix"); var f = FIX[fixMode];
        $("fix-h").textContent = f[0]; $("fix-hint").textContent = f[1]; $("fix").placeholder = f[2];
        $("fix-lines").hidden = fixMode !== "script"; $("fix").style.minHeight = fixMode === "script" ? "64px" : "";
        fs.open(); (fixMode === "script" ? $("fl-question") : $("fix")).focus();
      };
    });
    if (fs) $("fix-x").onclick = fs.close;
    var fg = $("fix-go");
    if (fg) fg.onclick = function () {
      var t = $("fix").value.trim(), err = $("fix-err"), text;
      if (fixMode === "script") {
        var names = { question: "Question", teaser: "Teaser", answer: "Punchline", cta: "End card" }, changed = [];
        Object.keys(names).forEach(function (k) {
          var v = $("fl-" + k).value.trim();
          if (v !== ((j.script || {})[k] || "").trim()) changed.push(names[k] + ': "' + v + '"');
        });
        if (!changed.length && !t) { err.textContent = "Change a line or tell us how George should say it."; return; }
        text = (changed.length ? "Use these new lines exactly. " + changed.join("; ") + ". " : "") + (t ? "Voice: " + t : "");
        if (text.length > 420) { err.textContent = "That's a lot at once. Change fewer lines in this revision."; return; }
      } else {
        if (!t) { err.textContent = "Write what should change."; return; }
        text = "Picture: " + t;
      }
      fg.disabled = true; err.textContent = "";
      post("/api/job/" + token + "/fix", { text: text }).then(function (d) {
        fg.disabled = false;
        if (d.errors) { err.textContent = d.errors.join(" "); return; }
        fs.close(); poll(true);
      }).catch(function () { fg.disabled = false; err.textContent = "Couldn't reach the factory. Try again."; });
    };
    var ft = $("feat"), hd = $("handle"), hw = $("feat-handle");
    function saveFeat() { post("/api/job/" + token + "/feature", { ok: ft.checked, handle: hd ? hd.value : "" }); }
    if (ft) { ft.onchange = function () { if (hw) hw.hidden = !ft.checked; saveFeat(); }; if (hd) hd.onchange = saveFeat; }
  }

  function poll(force) {
    clearTimeout(timer);
    if (!api || !token) { app.innerHTML = '<h1>Demo mode</h1><p class="sub">Open this page from your video link.</p>'; return; }
    get("/api/job/" + token).then(function (j) {
      if (j.error) { app.innerHTML = '<h1>Link not found</h1><p class="sub">Check your email for the right link.</p>'; return; }
      var sig = JSON.stringify([j.status, j.drawing, j.animating, j.preview, j.progress && [j.progress.label, j.progress.pct], j.versions && j.versions.length, j.sb_changes_left, j.fixes_left, j.message]);
      var busy = document.activeElement && document.activeElement.tagName === "TEXTAREA" && document.activeElement.value;
      var sheetOpen = document.querySelector("dialog[open]");
      if (force || (sig !== last && !busy && !sheetOpen)) { last = sig; render(j); }
      var live = ["storyboarding", "rendering"].indexOf(j.status) >= 0 || j.drawing || j.animating;
      timer = setTimeout(poll, live ? 2000 : 8000);
    }).catch(function () { timer = setTimeout(poll, 5000); });
  }
  poll(true);
})();
