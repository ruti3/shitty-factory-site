// Private video page: storyboard review, paywall, render progress, download, fixes.
(function () {
  var api = (window.FACTORY && window.FACTORY.api) || "";
  var token = new URLSearchParams(location.search).get("t") || "";
  var app = document.getElementById("app");
  var last = null, timer = null, busy = false;

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function get(path) { return fetch(api + path).then(function (r) { return r.json(); }); }
  function post(path, body) {
    return fetch(api + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}) }).then(function (r) { return r.json(); });
  }
  // owner-only paywall skip: open the page once with &owner to save your admin password on this browser
  var OWNER_Q = /[?&]owner\b/.test(location.search);
  function ownerKey() { try { return localStorage.getItem("sf_ak") || ""; } catch (e) { return ""; } }
  function viewKey() { return "sf_view_" + token; }
  function getView() { try { return sessionStorage.getItem(viewKey()) || "written"; } catch (e) { return "written"; } }
  function setView(v) { try { sessionStorage.setItem(viewKey(), v); } catch (e) {} }
  function counterHtml(j) {
    var n = Math.max(0, j.sb_changes_left || 0);
    return '<span class="sb-count' + (n ? "" : " none") + '"><b>' + n + "</b> free change" + (n === 1 ? "" : "s") + " left</span>";
  }
  function secs(n) { n = Math.max(0, Math.round(n || 0)); return n >= 60 ? Math.ceil(n / 60) + " min" : n + " s"; }

  var STAGES = [["draw", "Drawing"], ["check", "Checking"], ["render", "Rendering"], ["final", "Final check"]];

  function scriptHtml(s) {
    var rows = [["Question", s.question], ["Teaser", s.teaser], ["Answer", s.answer], ["Call to action", s.cta]];
    return '<ul class="script-lines">' + rows.filter(function (r) { return r[1]; }).map(function (r) { return "<li><b>" + r[0] + "</b> " + esc(r[1]) + "</li>"; }).join("") + "</ul>";
  }

  function progressHtml(p, fallback) {
    p = p || { label: fallback, pct: null, eta_s: null, stage: "draw" };
    var idx = STAGES.map(function (x) { return x[0]; }).indexOf(p.stage);
    var pct = typeof p.pct === "number" ? p.pct : null;
    var stages = STAGES.map(function (x, i) { return '<li class="' + (i < idx ? "done" : i === idx ? "on" : "") + '">' + x[1] + "</li>"; }).join("");
    return '<div class="panel"><div class="progress-wrap">' +
      '<div class="progress-label"><span><i class="pulse"></i>' + esc(p.label) + "</span><span>" + (p.eta_s ? "about " + secs(p.eta_s) + " left" : "") + "</span></div>" +
      '<div class="bar big" role="progressbar" aria-valuemin="0" aria-valuemax="100"' + (pct != null ? ' aria-valuenow="' + pct + '"' : "") + '><i style="width:' + (pct != null ? Math.max(4, pct) : 12) + '%"></i></div>' +
      '<ul class="stages">' + stages + "</ul></div>" +
      '</div>';
  }

  function stepsHtml(cur) {
    var names = ["Script", "Written visualboard", "Visualboard", "Render video", "Review"];
    return '<ol class="tl" aria-label="Steps">' + names.map(function (n, i) {
      var k = i + 1;
      return '<li class="' + (k < cur ? "done" : k === cur ? "on" : "") + '"' + (k === cur ? ' aria-current="step"' : "") + '><b>' + (k < cur ? "\u2713" : k) + "</b><span>" + n + "</span></li>";
    }).join("") + "</ol>";
  }

  var BEAT_LINE = { question: "question", tease: "teaser", answer: "answer", punch: "answer", black_cta: "cta" };
  var BEAT_NAME = { question: "The question", tease: "The teaser", answer: "The answer", punch: "The punch", black_cta: "The call to action" };
  function viewerHtml(j) {
    var cards = (j.storyboard && j.storyboard.cards) || [];
    var strip = '<div class="v-dots" id="v-dots" role="tablist" aria-label="All cards">' + cards.map(function (c, i) {
      return '<button type="button" role="tab" data-i="' + i + '" aria-label="Card ' + (i + 1) + '">' +
        (c.sketch ? '<img alt="" src="data:image/svg+xml;charset=utf-8,' + encodeURIComponent(c.sketch) + '">' : "") + "<b>" + (i + 1) + "</b></button>";
    }).join("") + "</div>";
    return '<div class="viewer" id="viewer" data-n="' + cards.length + '" tabindex="0" aria-label="Storyboard, card by card">' +
      '<div class="v-frame"><div class="v-pic" id="v-pic"></div><p class="v-sub" id="v-sub"></p></div>' +
      '<div class="v-side"><p class="v-count" id="v-count"></p><h2 class="v-beat" id="v-beat"></h2><p class="v-desc" id="v-desc"></p>' +
      '<div class="v-nav"><button class="btn ghost" id="v-prev" type="button">Previous</button><button class="btn" id="v-next" type="button">Next card</button></div>' +
      (j.sb_changes_left > 0 ? '<button class="v-change" id="v-change" type="button">Change this card</button>' +
        '<div class="v-ask" id="v-ask" hidden><textarea class="ask" id="v-ask-t" maxlength="280"></textarea>' +
        '<p class="err" id="v-ask-err" role="alert"></p><div class="say"><button class="btn ghost" id="v-ask-go" type="button">Send change</button></div></div>' : "") + "</div></div>" + strip;
  }
  function wireViewer(j) {
    var v = document.getElementById("viewer"); if (!v) return;
    var cards = (j.storyboard && j.storyboard.cards) || [], i = 0, cur = -1;
    var dots = document.querySelectorAll("#v-dots button");
    function show(n) {
      i = Math.max(0, Math.min(cards.length - 1, n)); var c = cards[i];
      var line = c.beat === "black_cta" ? "" : ((j.script && j.script[BEAT_LINE[c.beat]]) || "");
      var ask = document.getElementById("v-ask");
      if (ask && cur !== i) { ask.hidden = true; document.getElementById("v-ask-t").value = ""; document.getElementById("v-ask-err").textContent = ""; }
      cur = i;
      var ta = document.getElementById("v-ask-t"); if (ta) ta.placeholder = "What should be different in card " + (i + 1) + "?";
      document.getElementById("v-pic").innerHTML = c.sketch || "";
      document.getElementById("v-sub").textContent = line;
      document.getElementById("v-sub").hidden = !line;
      document.getElementById("v-count").textContent = "Card " + (i + 1) + " of " + cards.length;
      document.getElementById("v-beat").textContent = (BEAT_NAME[c.beat] || "Card");
      document.getElementById("v-desc").textContent = c.picture;
      document.getElementById("v-prev").disabled = i === 0;
      var nx = document.getElementById("v-next"), last = i === cards.length - 1;
      nx.disabled = false; nx.textContent = last ? "Generate video" : "Next card"; nx.classList.toggle("final", last);
      dots.forEach(function (d, k) { d.setAttribute("aria-selected", k === i ? "true" : "false"); });
    }
    document.getElementById("v-prev").onclick = function () { show(i - 1); };
    document.getElementById("v-next").onclick = function () {
      if (i === cards.length - 1) { var g = document.getElementById("get"); if (g) g.click(); return; }
      show(i + 1);
    };
    dots.forEach(function (d) { d.onclick = function () { show(+d.getAttribute("data-i")); }; });
    var vc = document.getElementById("v-change");
    if (vc) {
      var box = document.getElementById("v-ask"), t = document.getElementById("v-ask-t"), er = document.getElementById("v-ask-err"), go = document.getElementById("v-ask-go");
      vc.onclick = function () { box.hidden = !box.hidden; if (!box.hidden) t.focus(); };
      go.onclick = function () {
        var txt = t.value.trim(); if (!txt) { er.textContent = "Write what should change."; return; }
        go.disabled = true; er.textContent = "";
        post("/api/job/" + token + "/change", { text: "Card " + (i + 1) + ": " + txt }).then(function (d) {
          go.disabled = false;
          if (d.errors) { er.textContent = d.errors.join(" "); return; }
          setView("written"); poll(true);
        }).catch(function () { go.disabled = false; er.textContent = "Couldn't reach the factory. Try again."; });
      };
      t.addEventListener("keydown", function (e) { e.stopPropagation(); });
    }
    v.addEventListener("keydown", function (e) { if (e.key === "ArrowRight") show(i + 1); else if (e.key === "ArrowLeft") show(i - 1); });
    if (cards.length) show(0);
  }

  function gateHtml(j) {
    var first = (j.storyboard && j.storyboard.cards || [])[0];
    var sk = first && first.sketch ? '<div class="sk">' + first.sketch + "</div>" : "";
    return '<section class="gate" hidden><div class="lock">' + sk + '<b><span><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg></span></b></div>' +
      '<div><p class="gate-k">Storyboard looks right?</p><h2>Now let\'s make it a real reel.</h2><p>Voice, music, animation, the works. You watch it render, then download the MP4.</p>' +
      '<button class="btn" id="get" type="button">Get my video</button>' +
      '<p class="fine">$3 once. Includes ' + j.fixes_left + " fixes after you watch it. If we can't make it, you don't pay.</p></div></section>" +
      '<dialog class="sheet" id="sheet" aria-labelledby="sheet-h"><div class="sheet-in"><h2 id="sheet-h">Unlock your video</h2>' +
      '<div class="amount">$3<small>once, no account</small></div><ul><li>Up to 20 seconds, vertical, with voice and music</li><li>' + j.fixes_left + ' fixes after you watch it</li><li>If we can\'t make it, you don\'t pay</li></ul>' +
      '<button class="btn wide" id="pay" type="button">Continue to payment</button><p class="secure">Secure checkout on the next page.</p><button class="close" id="sheet-x" type="button">Keep editing</button></div></dialog>';
  }

  function render(j) {
    var h = "", st = j.status;
    if (st === "storyboarding") {
      h += "<h1>Writing your plan</h1><p class=\"sub\">This takes about 20 seconds.</p>" + progressHtml(j.progress, "Writing your plan");
    } else if (st === "storyboard_ready" && getView() === "written") {
      h += "<h1>Your written visualboard</h1><p class=\"sub\">Read the plan, scene by scene.</p>" + '<div class="sb-bar">' + counterHtml(j) + "</div>";
      if (j.message) h += '<p class="notice">' + esc(j.message) + "</p>";
      h += '<div class="panel"><ol class="wb">' + ((j.storyboard && j.storyboard.cards) || []).map(function (c, i) {
        var line = (j.script && j.script[BEAT_LINE[c.beat]]) || "";
        return '<li><b class="wb-n">' + (i + 1) + '</b><div><p class="wb-beat">' + esc(BEAT_NAME[c.beat] || "Card") + "</p><p class=\"wb-pic\">" + esc(c.picture) + "</p>" +
          (line ? '<p class="wb-line">\u201c' + esc(line) + "\u201d</p>" : "") +
          (j.sb_changes_left > 0 ? '<button class="wb-chg" type="button" data-i="' + i + '">Change this scene</button>' +
            '<div class="wb-ask" hidden><textarea class="ask" maxlength="280" placeholder="What should be different in this scene?"></textarea>' +
            '<p class="err" role="alert"></p><div class="say"><button class="btn ghost wb-send" type="button">Send change</button></div></div>' : "") +
          "</div></li>";
      }).join("") + '</ol><div class="say"><button class="btn" id="wb-go" type="button">Looks good, draw it</button></div></div>';
      if (j.sb_changes_left > 0) {
        h += '<div class="panel chg-panel"><label for="chg" style="font-weight:650">What should change?</label>' +
          '<textarea class="ask" id="chg" maxlength="300" placeholder="Scene 3: make the cat bigger. Scene 1: put it in a kitchen."></textarea>' +
          '<p class="err" id="chg-err" role="alert"></p><div class="say"><button class="btn ghost" id="chg-go">Change the plan</button></div></div>';
      }
    } else if (st === "storyboard_ready") {
      h += "<h1>Your visualboard</h1><p class=\"sub\">Flip through it, card by card.</p>" +
        '<div class="sb-bar"><button class="btn ghost sb-back" id="wb-back" type="button">\u2190 <span class="lg">Back to the&nbsp;</span>written version</button>' + counterHtml(j) + "</div>";
      if (j.message) h += '<p class="notice">' + esc(j.message) + "</p>";
      if (j.drawing) { h += progressHtml(j.progress, "Drawing your cards"); }
      else h += '<div class="panel">' + viewerHtml(j) + "</div>";
      if (OWNER_Q && !ownerKey()) {
        h += '<div class="panel"><label for="ak" style="font-weight:650">Owner password (skips payment on this browser)</label>' +
          '<input type="password" id="ak" autocomplete="current-password"><div class="say"><button class="btn ghost" id="ak-go" type="button">Save</button></div></div>';
      }
      if (j.sb_changes_left > 0) {
        h += '<div class="panel chg-panel"><label for="chg" style="font-weight:650">What should change?</label>' +
          '<textarea class="ask" id="chg" maxlength="300" placeholder="Card 3: make the cat bigger. Card 1: put the scene in a kitchen."></textarea>' +
          '<p class="err" id="chg-err" role="alert"></p><div class="say"><button class="btn ghost" id="chg-go">Change the storyboard</button></div></div>';
      }
      if (!j.drawing) h += gateHtml(j);
    } else if (st === "rendering") {
      h += "<h1>Making your video</h1><p class=\"sub\">Paid and on its way.</p>" + progressHtml(j.progress, "Starting");
    } else if (st === "done") {
      var v = j.versions[j.versions.length - 1];
      h += "<h1>Your video is ready</h1><p class=\"sub\">" + v.seconds.toFixed(0) + " seconds. Download it and post it.</p>";
      if (j.message) h += '<p class="notice">' + esc(j.message) + "</p>";
      h += '<div class="player"><video controls playsinline preload="metadata" src="' + api + "/api/job/" + token + "/video/" + v.n + '"></video></div>' +
        '<label class="check" style="justify-content:center"><input type="checkbox" id="feat"' + (j.feature_ok ? " checked" : "") + '> <span>Feature my video on Curio Shitty <em>(you can change your mind)</em></span></label>' +
        '<div id="feat-handle" style="max-width:340px;margin:0 auto 16px"' + (j.feature_ok ? "" : " hidden") + '><input type="text" id="handle" maxlength="31" placeholder="Instagram handle to tag (optional)" value="' + esc(j.handle) + '"></div>' +
        '<div class="say" style="justify-content:center"><a class="btn inline" href="' + api + "/api/job/" + token + "/video/" + v.n + '?download=1" download>Download the MP4</a></div>';
      if (j.fixes_left > 0) {
        h += '<div class="panel" style="margin-top:24px"><label for="fix" style="font-weight:650">Want a fix? ' + j.fixes_left + " left, included.</label>" +
          '<p class="sub" style="margin:4px 0 8px">The picture, or the voice: slower, faster, a longer pause, a word said differently.</p>' +
          '<textarea class="ask" id="fix" maxlength="300" placeholder="Say the answer slower and make the toilet bigger."></textarea>' +
          '<p class="err" id="fix-err" role="alert"></p><div class="say"><button class="btn ghost" id="fix-go">Fix it</button></div></div>';
      } else {
        h += '<p class="sub" style="text-align:center;margin-top:20px">You used both fixes. Want another take? <a href="./">Start a new one.</a></p>';
      }
    } else if (st === "too_long") {
      h += "<h1>A bit too long</h1><p class=\"notice bad\">" + esc(j.message) + '</p><p><a class="btn inline" href="./">Edit your lines</a></p>';
    } else if (st === "failed") {
      h += "<h1>We couldn't finish this one</h1><p class=\"notice bad\">" + esc(j.message) + '</p><p><a class="btn inline" href="./">Start a new one</a></p>';
    } else {
      h += "<h1>We can't make this one</h1><p class=\"notice bad\">" + esc(j.message || "Try a different joke.") + '</p><p><a class="btn inline" href="./">Start a new one</a></p>';
    }
    var step = { storyboarding: 2, storyboard_ready: getView() === "written" ? 2 : 3, rendering: 4, done: 5 }[st];
    app.innerHTML = '<div class="reveal">' + (step ? stepsHtml(step) : "") + h + "</div>";
    wire(j);
  }

  function wire(j) {
    wireViewer(j);
    document.querySelectorAll(".wb-chg").forEach(function (b) {
      var box = b.nextElementSibling, ta = box.querySelector("textarea"), er = box.querySelector(".err"), send = box.querySelector(".wb-send");
      b.onclick = function () { box.hidden = !box.hidden; if (!box.hidden) ta.focus(); };
      send.onclick = function () {
        var t = ta.value.trim(); if (!t) { er.textContent = "Write what should change."; return; }
        send.disabled = true; er.textContent = "";
        post("/api/job/" + token + "/change", { text: "Scene " + (+b.getAttribute("data-i") + 1) + ": " + t }).then(function (d) {
          send.disabled = false;
          if (d.errors) { er.textContent = d.errors.join(" "); return; }
          setView("written"); poll(true);
        }).catch(function () { send.disabled = false; er.textContent = "Couldn't reach the factory. Try again."; });
      };
    });
    var wg = document.getElementById("wb-go");
    if (wg) wg.onclick = function () { setView("visual"); render(j); window.scrollTo(0, 0); };
    var wbk = document.getElementById("wb-back");
    if (wbk) wbk.onclick = function (e) { e.preventDefault(); setView("written"); render(j); window.scrollTo(0, 0); };
    var akg = document.getElementById("ak-go");
    if (akg) akg.onclick = function () { try { localStorage.setItem("sf_ak", document.getElementById("ak").value.trim()); } catch (e) {} render(j); };
    var get = document.getElementById("get"), sheet = document.getElementById("sheet");
    if (get && ownerKey()) {
      get.textContent = "Generate video (owner, free)";
      get.onclick = function () {
        get.disabled = true;
        fetch(api + "/api/admin/job/" + token + "/free", { method: "POST", headers: { "Content-Type": "application/json", "X-Admin-Key": ownerKey() }, body: "{}" })
          .then(function (r) { return r.json().then(function (d) { return [r.status, d]; }); })
          .then(function (x) {
            get.disabled = false;
            if (x[0] === 403) { try { localStorage.removeItem("sf_ak"); } catch (e) {} alert("Wrong owner password. Open the page with &owner to enter it again."); return; }
            if (x[1].error) { alert(x[1].error); return; }
            poll(true);
          }).catch(function () { get.disabled = false; });
      };
    } else if (get && sheet) {
      get.onclick = function () { if (sheet.showModal) sheet.showModal(); else sheet.setAttribute("open", ""); };
      document.getElementById("sheet-x").onclick = function () { if (sheet.close) sheet.close(); else sheet.removeAttribute("open"); };
      sheet.addEventListener("click", function (e) { if (e.target === sheet && sheet.close) sheet.close(); });
    }
    var pay = document.getElementById("pay");
    if (pay) pay.onclick = function () {
      pay.disabled = true; pay.textContent = "Opening checkout...";
      post("/api/job/" + token + "/checkout").then(function (d) {
        if (d.url) location.href = d.url; else { pay.disabled = false; pay.textContent = "Continue to payment"; alert(d.error || "Checkout isn't available right now."); }
      }).catch(function () { pay.disabled = false; pay.textContent = "Continue to payment"; });
    };
    function ask(btnId, areaId, errId, path) {
      var b = document.getElementById(btnId); if (!b) return;
      b.onclick = function () {
        var t = document.getElementById(areaId).value.trim(), err = document.getElementById(errId);
        if (!t) { err.textContent = "Write what should change."; return; }
        b.disabled = true; err.textContent = "";
        post(path, { text: t }).then(function (d) {
          b.disabled = false;
          if (d.errors) { err.textContent = d.errors.join(" "); return; }
          if (path.indexOf("/change") > 0) setView("written");
          poll(true);
        }).catch(function () { b.disabled = false; err.textContent = "Couldn't reach the factory. Try again."; });
      };
    }
    var ft = document.getElementById("feat");
    var hd = document.getElementById("handle"), hw = document.getElementById("feat-handle");
    function saveFeat() { post("/api/job/" + token + "/feature", { ok: ft.checked, handle: hd ? hd.value : "" }); }
    if (ft) { ft.onchange = function () { if (hw) hw.hidden = !ft.checked; saveFeat(); }; if (hd) hd.onchange = saveFeat; }
    ask("chg-go", "chg", "chg-err", "/api/job/" + token + "/change");
    ask("fix-go", "fix", "fix-err", "/api/job/" + token + "/fix");
  }

  function poll(force) {
    clearTimeout(timer);
    if (!api || !token) { app.innerHTML = '<h1>Demo mode</h1><p class="sub">Open this page from your video link.</p>'; return; }
    get("/api/job/" + token).then(function (j) {
      if (j.error) { app.innerHTML = '<h1>Link not found</h1><p class="sub">Check your email for the right link.</p>'; return; }
      var sig = JSON.stringify([j.status, j.drawing, j.progress && [j.progress.label, j.progress.pct], j.versions && j.versions.length, j.sb_changes_left, j.fixes_left, j.message]);
      var typing = document.activeElement && document.activeElement.tagName === "TEXTAREA" && document.activeElement.value;
      if (force || sig !== last) { if (!typing || force) { last = sig; render(j); } }
      var live = ["storyboarding", "rendering"].indexOf(j.status) >= 0 || j.drawing;
      timer = setTimeout(poll, live ? 2000 : 8000);
    }).catch(function () { timer = setTimeout(poll, 5000); });
  }
  poll(true);
})();
