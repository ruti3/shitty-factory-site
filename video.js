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
  var OWNER_Q = /[?&]owner\b/.test(location.search) || !!(window.FACTORY && window.FACTORY.owner);   // local test copy sets owner
  function ownerKey() { try { return localStorage.getItem("sf_ak") || ""; } catch (e) { return ""; } }
  function secs(n) { n = Math.max(0, Math.round(n || 0)); return n >= 60 ? Math.ceil(n / 60) + " min" : n + " s"; }

  function stepsHtml(cur) {
    var names = ["Ask", "Preview", "Get video"];
    return '<ol class="cr-steps" aria-label="Steps">' + names.map(function (n, i) {
      var k = i + 1, done = k < cur;
      return '<li class="' + (done ? "done" : k === cur ? "on" : "") + '"' + (k === cur ? ' aria-current="step"' : "") + ">" + (done ? "✓ " : "") + n + "</li>";
    }).join("") + "</ol>";
  }

  // a video-shaped placeholder while the preview or the full video is being made
  // waiting lines, swapped every few seconds so nobody stares at a bar
  var QUIPS = {
    // two captions per behind-the-scenes scene, in scene order (see BTS)
    preview: ["George is warming up his voice", "Mi mi mi. Very serious. Very British",
      "The poop is in makeup", "Powdering the star of the show",
      "Lights. Camera", "Take 47. George forgot his line",
      "And... action", "The actor is giving it everything",
      "Peer review: the poop approved", "Ironing the subtitles"],
    render: ["Animating every single eyebrow raise", "George is doing take 47", "Adding the science sparkle", "Flushing out the bad frames",
      "Zooming in on the important stuff", "Polishing the poop", "Rendering at full stupidity", "Rolling the grain. Artisanal grain",
      "Packing your MP4 in a little box", "Almost there. Don't flush yet"]
  };
  var quipKind = "preview", quipI = 0, quipTimer = null;
  function quipTick() {
    var el = document.getElementById("cr-quip"); if (!el) { clearInterval(quipTimer); quipTimer = null; return; }
    var list = QUIPS[quipKind]; quipI = (quipI + 1) % list.length;
    el.classList.remove("in"); void el.offsetWidth; el.textContent = list[quipI] + "..."; el.classList.add("in");
    var bts = document.getElementById("bts"); if (bts) bts.setAttribute("data-s", Math.floor(quipI / 2) % 5);
  }
  var POOP = '<svg class="cr-poop" viewBox="0 -30 120 140" aria-hidden="true"><g class="cr-stink"><path d="M34 -4c-6-8 6-12 0-20"/><path d="M60 -10c-6-8 6-12 0-20"/><path d="M86 -4c-6-8 6-12 0-20"/></g>' +
    '<g class="cr-body"><ellipse cx="60" cy="104" rx="42" ry="5" fill="#000" opacity=".25"/><path d="M60 6c8 6 4 14-2 18 14 2 22 10 22 18 14 3 24 12 24 24 0 18-18 30-44 30S16 84 16 66c0-12 10-21 24-24 0-8 8-16 22-18-8-4-8-12-2-18z" fill="#7C4B2B"/>' +
    '<path d="M32 70c4-14 20-14 26-8" stroke="#9A6137" stroke-width="5" fill="none" stroke-linecap="round" opacity=".7"/>' +
    '<circle cx="46" cy="72" r="9" fill="#fff"/><circle cx="76" cy="72" r="9" fill="#fff"/><circle class="cr-eye" cx="48" cy="75" r="4.2" fill="#2B1B12"/><circle class="cr-eye" cx="78" cy="75" r="4.2" fill="#2B1B12"/>' +
    '<path d="M35 66h22M65 66h22" stroke="#4F2E19" stroke-width="4" stroke-linecap="round"/><ellipse cx="34" cy="86" rx="6" ry="3.5" fill="#E08068" opacity=".7"/><ellipse cx="88" cy="86" rx="6" ry="3.5" fill="#E08068" opacity=".7"/>' +
    '<path d="M52 90q8 4 16 0" stroke="#4F2E19" stroke-width="3" fill="none" stroke-linecap="round"/></g></svg>';

  // Behind the scenes (ruthi 2026-12-15): a little square "making of" that plays while the preview is made,
  // so the ~90 s wait is something to watch. Five scenes, two captions each (QUIPS.preview, in order).
  function btsPoop(x, y, s, extra) {
    return '<g transform="translate(' + x + " " + y + ") scale(" + s + ')"><g class="bts-bob"><ellipse cx="60" cy="104" rx="42" ry="5" fill="#000" opacity=".2"/>' +
      '<path d="M60 6c8 6 4 14-2 18 14 2 22 10 22 18 14 3 24 12 24 24 0 18-18 30-44 30S16 84 16 66c0-12 10-21 24-24 0-8 8-16 22-18-8-4-8-12-2-18z" fill="#7C4B2B" stroke="#19243B" stroke-width="2.5"/>' +
      '<circle cx="46" cy="72" r="9" fill="#fff"/><circle cx="76" cy="72" r="9" fill="#fff"/><circle cx="48" cy="75" r="4.2" fill="#2B1B12"/><circle cx="78" cy="75" r="4.2" fill="#2B1B12"/>' +
      '<path d="M35 64h22M65 64h22" stroke="#4F2E19" stroke-width="4" stroke-linecap="round"/><ellipse cx="34" cy="86" rx="6" ry="3.5" fill="#E08068" opacity=".8"/><ellipse cx="88" cy="86" rx="6" ry="3.5" fill="#E08068" opacity=".8"/>' +
      '<path d="M52 90q8 4 16 0" stroke="#4F2E19" stroke-width="3" fill="none" stroke-linecap="round"/>' + (extra || "") + "</g></g>";
  }
  var BTS_ROOM = '<rect width="240" height="240" fill="#73A5A0"/><rect y="176" width="240" height="64" fill="#E76F51"/><rect y="172" width="240" height="6" fill="#19243B"/>';
  var BTS = '<div class="bts" id="bts" data-s="0" aria-hidden="true"><svg viewBox="0 0 240 240">' +
    // 0: George warms up at the microphone
    '<g class="bts-s bts-s0">' + BTS_ROOM +
      '<text class="bts-note bts-n1" x="52" y="96">♪</text><text class="bts-note bts-n2" x="34" y="70">♫</text><text class="bts-note bts-n3" x="70" y="56">♪</text>' +
      '<path d="M76 240v-44c0-24 20-38 46-38s46 14 46 38v44z" fill="#19243B"/><path d="M110 160l12 10 12-10-12-4z" fill="#F4C451" stroke="#19243B" stroke-width="2"/>' +
      '<g class="bts-sway"><circle cx="122" cy="116" r="36" fill="#F3C9A5" stroke="#19243B" stroke-width="3"/>' +
      '<path d="M88 106c2-30 66-30 68 0-14-12-54-12-68 0z" fill="#8A8F98" stroke="#19243B" stroke-width="2.5"/>' +
      '<path d="M84 114c0-50 76-50 76 0" fill="none" stroke="#19243B" stroke-width="6" stroke-linecap="round"/><rect x="76" y="104" width="14" height="26" rx="6" fill="#E76F51" stroke="#19243B" stroke-width="2.5"/><rect x="154" y="104" width="14" height="26" rx="6" fill="#E76F51" stroke="#19243B" stroke-width="2.5"/>' +
      '<path d="M104 112q6-5 12 0M128 112q6-5 12 0" stroke="#19243B" stroke-width="3" fill="none" stroke-linecap="round"/>' +
      '<path d="M104 128q9-8 18 0 9-8 18 0-9 6-18 1-9 5-18-1z" fill="#8A8F98" stroke="#19243B" stroke-width="2"/>' +
      '<ellipse class="bts-mouth" cx="122" cy="139" rx="7" ry="6" fill="#5A1F1F" stroke="#19243B" stroke-width="2"/></g>' +
      '<path d="M206 240V168l-26-22" fill="none" stroke="#19243B" stroke-width="5" stroke-linecap="round"/><rect x="160" y="126" width="22" height="34" rx="11" transform="rotate(-50 171 143)" fill="#4A5568" stroke="#19243B" stroke-width="3"/>' +
    "</g>" +
    // 1: the poop in the makeup chair
    '<g class="bts-s bts-s1">' + BTS_ROOM +
      '<rect x="48" y="22" width="144" height="122" rx="12" fill="#F3EDDC" stroke="#19243B" stroke-width="3"/><rect x="60" y="34" width="120" height="98" rx="6" fill="#CFE6E2" stroke="#19243B" stroke-width="2"/>' +
      [54, 84, 114, 144, 174].map(function (x, i) { return '<circle class="bts-bulb" style="animation-delay:' + (i * 0.15) + 's" cx="' + (x + 6) + '" cy="22" r="6" fill="#F4C451" stroke="#19243B" stroke-width="2"/>'; }).join("") +
      '<rect x="78" y="196" width="84" height="12" rx="4" fill="#19243B"/><rect x="114" y="206" width="12" height="34" fill="#19243B"/>' +
      btsPoop(60, 92, 1) +
      '<g class="bts-brush"><rect x="182" y="150" width="9" height="50" rx="4" transform="rotate(38 186 175)" fill="#F4C451" stroke="#19243B" stroke-width="2.5"/><ellipse cx="166" cy="150" rx="12" ry="9" transform="rotate(38 166 150)" fill="#F7B5C8" stroke="#19243B" stroke-width="2.5"/></g>' +
      '<g class="bts-puff"><circle cx="150" cy="156" r="5" fill="#fff"/><circle cx="160" cy="166" r="4" fill="#fff"/><circle cx="146" cy="170" r="3" fill="#fff"/></g>' +
    "</g>" +
    // 2: camera and clapperboard
    '<g class="bts-s bts-s2">' + BTS_ROOM +
      '<path d="M66 150L40 236M66 150l26 86M66 150v86" stroke="#19243B" stroke-width="5" stroke-linecap="round"/>' +
      '<circle class="bts-reel" cx="46" cy="88" r="17" fill="#4A5568" stroke="#19243B" stroke-width="3" stroke-dasharray="9 6"/><circle class="bts-reel" cx="86" cy="88" r="17" fill="#4A5568" stroke="#19243B" stroke-width="3" stroke-dasharray="9 6"/>' +
      '<rect x="26" y="102" width="82" height="50" rx="8" fill="#19243B"/><path d="M108 116l26-10v42l-26-10z" fill="#4A5568" stroke="#19243B" stroke-width="3" stroke-linejoin="round"/>' +
      '<circle class="bts-rec" cx="42" cy="118" r="6" fill="#FF4D4D"/><text x="54" y="123" font-size="13" font-weight="800" fill="#F3EDDC" font-family="Nunito,sans-serif">REC</text>' +
      '<g class="bts-board"><rect x="140" y="112" width="88" height="62" rx="5" fill="#19243B"/><text x="184" y="140" text-anchor="middle" font-size="13" font-weight="800" fill="#F3EDDC" font-family="Nunito,sans-serif">TAKE</text><text x="184" y="164" text-anchor="middle" font-size="22" font-weight="800" fill="#F4C451" font-family="Nunito,sans-serif">47</text>' +
      '<g class="bts-clap"><rect x="140" y="94" width="88" height="16" rx="3" fill="#F3EDDC" stroke="#19243B" stroke-width="3"/><path d="M152 94l10 16M174 94l10 16M196 94l10 16M218 94l8 13" stroke="#19243B" stroke-width="6"/></g></g>' +
      '<path class="bts-snap" d="M132 84l-8-10M140 76l-2-13M150 80l6-11" stroke="#F4C451" stroke-width="4" stroke-linecap="round"/>' +
    "</g>" +
    // 3: action! the actor gives it everything
    '<g class="bts-s bts-s3">' + BTS_ROOM +
      '<rect x="150" y="84" width="50" height="76" rx="8" fill="#F3EDDC" stroke="#19243B" stroke-width="3"/><rect x="160" y="98" width="12" height="6" rx="3" fill="#8A8F98"/>' +
      '<path d="M92 160h104c0 30-18 44-36 44h-34c-18 0-34-14-34-44z" fill="#F3EDDC" stroke="#19243B" stroke-width="3"/><rect x="128" y="202" width="36" height="38" fill="#F3EDDC" stroke="#19243B" stroke-width="3"/><rect x="84" y="154" width="116" height="12" rx="6" fill="#fff" stroke="#19243B" stroke-width="3"/>' +
      '<g class="bts-strain"><path d="M104 158v-40c0-18 12-26 26-26s26 8 26 26v40z" fill="#F4C451" stroke="#19243B" stroke-width="3"/>' +
      '<circle cx="130" cy="64" r="28" fill="#F3C9A5" stroke="#19243B" stroke-width="3"/><circle class="bts-red" cx="130" cy="64" r="28" fill="#E5484D"/>' +
      '<path d="M104 54c4-26 48-26 52 0-12-8-40-8-52 0z" fill="#4F2E19" stroke="#19243B" stroke-width="2.5"/>' +
      '<path d="M114 62l10 5M146 62l-10 5" stroke="#19243B" stroke-width="3.5" stroke-linecap="round"/><path d="M120 80q10-7 20 0" stroke="#19243B" stroke-width="3" fill="none" stroke-linecap="round"/>' +
      '<path class="bts-sweat" d="M162 50q5 8 0 12-5-4 0-12z" fill="#CFE8FF" stroke="#19243B" stroke-width="2"/></g>' +
      '<path d="M100 150c-6 22-4 44 2 66h22l-4-30" fill="#3B5B8C" stroke="#19243B" stroke-width="3" stroke-linejoin="round"/><path d="M96 216h30v10H92z" fill="#19243B"/>' +
      '<g class="bts-plop"><path d="M38 150l10 8 6-13 6 13 11-8-4 13 13 3-12 6 6 12-13-4-3 13-6-12-11 7 4-13-13-3 12-6z" fill="#F4C451" stroke="#19243B" stroke-width="2.5" stroke-linejoin="round"/><text x="54" y="174" text-anchor="middle" font-size="11" font-weight="800" fill="#19243B" font-family="Nunito,sans-serif">PLOP</text></g>' +
    "</g>" +
    // 4: peer review, the poop approves
    '<g class="bts-s bts-s4">' + BTS_ROOM +
      btsPoop(18, 64, 1, '<circle cx="46" cy="72" r="13" fill="none" stroke="#19243B" stroke-width="3.5"/><circle cx="76" cy="72" r="13" fill="none" stroke="#19243B" stroke-width="3.5"/><path d="M59 72h4M33 70l-10-5M89 70l10-5" stroke="#19243B" stroke-width="3.5" stroke-linecap="round"/>') +
      '<rect y="168" width="240" height="72" fill="#B8552F"/><rect y="164" width="240" height="8" fill="#19243B"/>' +
      '<rect x="136" y="178" width="84" height="50" rx="3" transform="rotate(-6 178 203)" fill="#F3EDDC" stroke="#19243B" stroke-width="2.5"/>' +
      '<text class="bts-ok" x="178" y="209" text-anchor="middle" transform="rotate(-12 178 203)" font-size="15" font-weight="800" fill="#E5484D" font-family="Nunito,sans-serif">APPROVED</text>' +
      '<g class="bts-stamp"><rect x="168" y="96" width="20" height="44" rx="8" fill="#19243B"/><rect x="154" y="138" width="48" height="16" rx="4" fill="#E5484D" stroke="#19243B" stroke-width="3"/></g>' +
    "</g>" +
    '<rect x="1.5" y="1.5" width="237" height="237" rx="16" fill="none" stroke="#19243B" stroke-width="3"/></svg>' +
    '<span class="bts-tag">Behind the scenes</span></div>';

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
  var FIX_CHIPS = [["Slower voice", "George should say it slower. "], ["Longer pause before the punchline", "Add a longer pause before the punchline. "], ["Change the drawing of ...", "Change the drawing of "], ["Change the words to ...", "Change the words to: "]];
  function chipsHtml(list) {
    return '<div class="vp-chips" role="group" aria-label="Ideas">' + list.map(function (c, i) { return '<button type="button" class="vp-chip" data-chip="' + i + '">' + esc(c[0]) + "</button>"; }).join("") + "</div>";
  }
  // compact card (same look as the loading card) for the "can't make it" states
  function cardHtml(title, text) {
    return '<div class="cr-stage cr-compact" role="status"><div class="cr-ph"><div class="cr-ph-in">' + POOP + "<b>" + esc(title) + '</b><p class="cr-quip">' + esc(text) + "</p></div></div></div>";
  }
  var STUCK_MS = 5 * 60 * 1000;
  function isLoading(j) { return j.status === "storyboarding" || (j.status === "storyboard_ready" && (j.drawing || j.animating || !j.preview)); }
  function isStuck(j) { return isLoading(j) && !j.preview_failed && Date.now() - startedAt() > STUCK_MS; }

  function placeholderHtml(title, p, kind) {
    p = p || {};
    var pct = typeof p.pct === "number" ? p.pct : null;
    if (kind !== quipKind) { quipKind = kind; quipI = 0; }
    return '<div class="cr-stage' + (kind === "preview" ? " cr-compact" : "") + '" role="status" aria-live="polite"><div class="cr-ph"><div class="cr-ph-in">' + (kind === "preview" ? BTS.replace('data-s="0"', 'data-s="' + (Math.floor(quipI / 2) % 5) + '"') : POOP) + "<b>" + esc(title) + "</b>" +
      '<p class="cr-quip in" id="cr-quip">' + esc(QUIPS[kind][quipI]) + "...</p>" +
      (kind === "preview" ? "</div></div></div>" :   // the preview has its own % bar and steps under the stage
      "<span>" + esc(p.label || "Starting") + (p.eta_s ? " · about " + secs(p.eta_s) : "") + "</span></div>" +
      '<div class="cr-ph-bar' + (pct == null ? " indet" : "") + '"><i' + (pct != null ? ' style="width:' + Math.max(4, pct) + '%"' : "") + "></i></div></div></div>");
  }

  function previewHtml(j) {
    var free = Math.max(0, j.sb_changes_left || 0);
    // ruthi 2026-12-14: it must be obvious this is a preview
    var tag = '<span class="cr-tag">Preview · opening only</span>';
    var stage = '<div class="cr-stage cr-pv">' + tag + '<video id="pv-v" controls playsinline preload="auto" src="' + api + "/api/job/" + token + "/preview/" + j.preview + '"></video>' +
      '<div class="cr-pv-end" id="pv-end" hidden><b>That was the preview.</b><span>The full video plays your whole script, ends on your end card, and has no preview label.</span><button class="cr-link" id="pv-again" type="button">Watch again</button></div></div>';
    return "<h1>Your free preview</h1>" +
      '<p class="cr-pv-sub">' + "The first few seconds of your reel. Pay to get the whole thing." + "</p>" +
      (j.message ? '<p class="notice">' + esc(j.message) + "</p>" : "") +
      stage +
      '<div class="cr-actions"><button class="vp-edit" id="pv-chg" type="button"' + (free ? "" : " disabled") + ">" + PENCIL + "<span>Edit video</span>" +
        '<small>' + (free ? free + " free change" + (free === 1 ? "" : "s") : "No free changes left") + "</small></button></div>" +
      (OWNER_Q && !ownerKey() ? '<div class="cr-sb" style="padding:16px;margin-top:16px"><label for="ak" style="font-weight:800">Owner password (skips payment here)</label>' +
        '<input type="password" id="ak" autocomplete="current-password" style="width:100%;margin:8px 0"><button class="cr-sec" id="ak-go" type="button">Save</button></div>' : "") +
      '<div class="cr-buy"><button class="cr-cta" id="get" type="button">Generate full video · $' + (j.price || 3) + "</button>" +
      '<p class="err" id="pay-err" role="alert"></p></div>' +
      // one box for every change, in their own words (ruthi 2026-12-14)
      (free ? '<dialog class="cr-sheet vp-sheet" id="chg-sheet" aria-labelledby="chg-h"><div class="cr-sheet-in">' +
        '<div class="vp-sh-top"><h2 id="chg-h">Edit video</h2><span class="vp-left">' + free + " free change" + (free === 1 ? "" : "s") + ' left</span>' +
        '<button class="vp-x" id="chg-x" type="button" aria-label="Close">&times;</button></div>' +
        '<label for="chg" class="vp-ask">What should we change?</label>' +
        chipsHtml(EDIT_CHIPS) +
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
        ? '<div class="cr-actions"><button class="vp-edit" id="fx-open" type="button">' + PENCIL + "<span>Edit video</span><small>" + j.fixes_left + " free change" + (j.fixes_left === 1 ? "" : "s") + " left</small></button></div>"
        : '<p class="cr-left">No free changes left.</p>') +
      '<p style="text-align:center;margin:6px 0 0"><a class="cr-link" href="./">Create another</a></p>' +
      (j.fixes_left > 0 ? '<dialog class="cr-sheet vp-sheet" id="fix-sheet" aria-labelledby="fix-h"><div class="cr-sheet-in">' +
        '<div class="vp-sh-top"><h2 id="fix-h">Edit video</h2><span class="vp-left">' + j.fixes_left + " free change" + (j.fixes_left === 1 ? "" : "s") + ' left</span>' +
        '<button class="vp-x" id="fix-x" type="button" aria-label="Close">&times;</button></div>' +
        '<label for="fix" class="vp-ask">What should we change?</label>' + chipsHtml(FIX_CHIPS) +
        '<textarea id="fix" maxlength="400" placeholder="Say it like you\'d text a friend. For example: slower voice, put a cat on the sofa."></textarea>' +
        '<p class="err" id="fix-err" role="alert"></p><button class="vp-go" id="fix-go" type="button">Fix my video</button>' +
        '<p class="vp-note">Takes about a minute. Uses 1 free change.</p></div></dialog>' : "");
    return h;
  }

  function render(j) {
    var h = "", st = j.status;
    // no sketch on screen (ruthi 2026-12-14): keep the loading card until the real animated preview is in
    try { if (j.script) sessionStorage.setItem("sf_edit", JSON.stringify(j.script)); } catch (e) {}   // before any state, so "Try again" can refill the form
    var again = '<a class="cr-cta" href="./?edit=1#make">Try again</a>';
    if (st === "storyboard_ready" && j.preview_failed) {
      h += "<h1>Your shit hit a snag.</h1>" + cardHtml("We couldn't make this preview", "Sometimes the drawing robot trips. Try again, or change your words.") + '<div class="cr-buy">' + again + "</div>";
    } else if (isStuck(j)) {
      h += "<h1>Your shit is taking shape.</h1>" + cardHtml("This is taking longer than usual", "Try again, or come back to this page in a few minutes.") + '<div class="cr-buy">' + again + "</div>";
    } else if (isLoading(j)) {
      h += "<h1>Your shit is taking shape.</h1>" + placeholderHtml("Making your free preview", j.progress || { label: "Writing the plan" }, "preview") + previewBarHtml(j);
    } else if (st === "storyboard_ready") {
      h += previewHtml(j);
    } else if (st === "rendering") {
      h += "<h1>Making your full video.</h1>" + placeholderHtml("Paid, on its way", j.progress, "render");
    } else if (st === "done") {
      h += doneHtml(j);
    } else if (st === "too_long") {
      h += "<h1>Your video is too long.</h1>" + cardHtml("Over 20 seconds", "Your words take longer than 20 seconds. Make them a bit shorter.") +
        '<div class="cr-actions"><a class="vp-edit" href="./?edit=1#make">' + PENCIL + "<span>Shorten my words</span></a></div>";
    } else if (st === "failed") {
      h += "<h1>We couldn't finish this one</h1><p class=\"notice bad\">" + esc(j.message) + '</p><p><a class="cr-sec" href="./">Start a new one</a></p>';
    } else {
      h += "<h1>We can't make this one</h1><p class=\"notice bad\">" + esc(j.message || "Try a different joke.") + '</p><p><a class="cr-sec" href="./">Start a new one</a></p>';
    }
    var step = { storyboarding: 2, storyboard_ready: 2, rendering: 3, done: 4 }[st];
    app.innerHTML = (step ? stepsHtml(step) : "") + h;
    if (document.getElementById("cr-quip") && !quipTimer) quipTimer = setInterval(quipTick, 3200);
    if ($("cr-pct") && !pctTimer) pctTimer = setInterval(pctTick, 500);
    if (st === "storyboard_ready" && !j.drawing && !j.animating) { try { sessionStorage.removeItem(t0Key); } catch (e) {} }
    var back = $("back"); if (back) back.hidden = !!(j.paid || st === "rendering" || st === "done");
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
    var cs = sheet("chg-sheet"), fs = sheet("fix-sheet");
    // the preview and the done page each have one "Edit video" sheet: same markup, different chips and endpoint
    function wireSheet(sh, openId, closeId, areaId, chips) {
      if (!sh || !$(openId)) return;
      $(openId).onclick = function () { sh.open(); $(areaId).focus(); };
      $(closeId).onclick = sh.close;
      document.querySelectorAll("#" + areaId + "-sheet .vp-chip").forEach(function (b) {
        b.onclick = function () {
          var t = $(areaId), add = chips[+b.getAttribute("data-chip")][1];
          t.value = (t.value.trim() ? t.value.trim() + " " : "") + add; t.focus(); t.setSelectionRange(t.value.length, t.value.length);
        };
      });
    }
    wireSheet(cs, "pv-chg", "chg-x", "chg", EDIT_CHIPS);
    wireSheet(fs, "fx-open", "fix-x", "fix", FIX_CHIPS);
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
    function ask(btnId, areaId, errId, path, sh) {
      var b = $(btnId); if (!b) return;
      b.onclick = function () {
        var t = $(areaId).value.trim(), err = $(errId);
        if (!t) { err.textContent = "Write what should change."; return; }
        b.disabled = true; err.textContent = "";
        post(path, { text: t }).then(function (d) {
          b.disabled = false;
          if (d.errors || d.error) { err.textContent = d.errors ? [].concat(d.errors).join(" ") : d.error; return; }
          if (sh) sh.close();
          poll(true);
        }).catch(function () { b.disabled = false; err.textContent = "Couldn't reach the factory. Try again."; });
      };
    }
    ask("chg-go", "chg", "chg-err", "/api/job/" + token + "/change", cs);
    ask("fix-go", "fix", "fix-err", "/api/job/" + token + "/fix", fs);
    var ft = $("feat"), hd = $("handle"), hw = $("feat-handle");
    function saveFeat() { post("/api/job/" + token + "/feature", { ok: ft.checked, handle: hd ? hd.value : "" }); }
    if (ft) { ft.onchange = function () { if (hw) hw.hidden = !ft.checked; saveFeat(); }; if (hd) hd.onchange = saveFeat; }
  }

  function poll(force) {
    clearTimeout(timer);
    if (!api || !token) { app.innerHTML = '<h1>Demo mode</h1><p class="sub">Open this page from your video link.</p>'; return; }
    get("/api/job/" + token).then(function (j) {
      if (j.error) { app.innerHTML = '<h1>Link not found</h1><p class="sub">Check your email for the right link.</p>'; return; }
      var sig = JSON.stringify([j.status, j.drawing, j.animating, j.preview, j.progress && [j.progress.label, j.progress.pct], j.versions && j.versions.length, j.sb_changes_left, j.fixes_left, j.message, j.preview_failed, j.paid, isStuck(j)]);
      var busy = document.activeElement && document.activeElement.tagName === "TEXTAREA" && document.activeElement.value;
      var sheetOpen = document.querySelector("dialog[open]");
      if (force || (sig !== last && !busy && !sheetOpen)) { last = sig; render(j); }
      var live = ["storyboarding", "rendering"].indexOf(j.status) >= 0 || j.drawing || j.animating;
      timer = setTimeout(poll, live ? 2000 : 8000);
    }).catch(function () { timer = setTimeout(poll, 5000); });
  }
  poll(true);
})();
