(function () {
  var ORIGIN = (window.VAULT_ORIGIN || "").replace(/\/+$/, "");
  var KEY = "mycatch.key";
  var $ = function (id) { return document.getElementById(id); };
  var timer = null, token = "";
  var m = /[#&]k=([A-Za-z0-9_-]{16,128})/.exec(location.hash || "");
  try {
    // 鑰匙留在網址上：iPhone「加入主畫面」會記住目前網址，主畫面 App 和 Safari 的儲存空間不共用。
    if (m) localStorage.setItem(KEY, m[1]);
    token = localStorage.getItem(KEY) || "";
  } catch (e) { token = m ? m[1] : ""; }

  function icon(name) {
    var ns = "http://www.w3.org/2000/svg";
    var s = document.createElementNS(ns, "svg"), u = document.createElementNS(ns, "use");
    u.setAttribute("href", "#i-" + name); s.appendChild(u); return s;
  }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function msg(t, err) { var s = $("msg"); s.textContent = t || ""; s.className = "msg" + (err ? " err" : ""); }
  function net(on) { $("net").className = "net " + (on ? "on" : "off"); $("net").setAttribute("aria-label", on ? "家裡電腦在線" : "連不上家裡電腦"); }

  function api(path, opt) {
    opt = opt || {};
    var h = { "Content-Type": "application/json" };
    if (token) h.Authorization = "Bearer " + token;
    return fetch(ORIGIN + path, { method: opt.method || "GET", headers: h, body: opt.body ? JSON.stringify(opt.body) : undefined })
      .then(function (r) { net(true); return r.json().then(function (j) { return { code: r.status, data: j }; }); },
            function (e) { net(false); throw e; });
  }

  function show(which) {
    $("gate").hidden = which !== "gate";
    $("desk").hidden = which !== "desk";
    if (which !== "desk" && timer) { clearInterval(timer); timer = null; }
  }

  function host(u) { try { return new URL(u).hostname.replace(/^www\./, ""); } catch (e) { return u; } }
  function pct(p) { var r = /(\d+(?:\.\d+)?)\s*%/.exec(p || ""); return r ? Math.min(100, Math.round(parseFloat(r[1]))) : null; }

  function card(j) {
    var yt = j.mode === "youtube";
    var running = j.status === "下載中" || j.status === "上字幕" || j.status === "整理中";
    var li = el("li", "job px" + (running ? " is-run" : j.status === "失敗" ? " is-bad" : ""));
    var k = el("span", "kind" + (yt ? " yt" : "")); k.appendChild(icon(yt ? "yt" : "web")); li.appendChild(k);
    var b = el("div", "body");
    b.appendChild(el("div", "title", j.title || j.file || host(j.url)));
    var p = pct(j.progress);
    if (running) {
      var bar = el("div", "bar"), fill = el("i"); fill.style.width = (p == null ? 8 : p) + "%"; bar.appendChild(fill); b.appendChild(bar);
    }
    var sub = el("div", "sub");
    if (j.file) { sub.appendChild(icon("file")); sub.appendChild(document.createTextNode(j.file)); }
    else sub.appendChild(document.createTextNode(j.url.replace(/^https?:\/\/(www\.)?/i, "")));
    b.appendChild(sub);
    if (j.message && (running || (j.status === "完成" && j.message !== "完成"))) b.appendChild(el("div", "sub", j.message));
    if (j.status === "失敗" && j.message) b.appendChild(el("div", "why", j.message));
    li.appendChild(b);
    var st = el("span", "state");
    if (j.status === "完成") { st.className += " ok"; st.appendChild(icon("check")); st.setAttribute("aria-label", "完成"); }
    else if (j.status === "失敗" || j.status === "已取消") { st.className += " bad"; st.appendChild(icon("x")); st.setAttribute("aria-label", j.status); }
    else if (running) { st.className += " run"; if (p != null) st.appendChild(document.createTextNode(p + "%")); st.appendChild(icon("spin")); }
    else { st.appendChild(icon("clock")); st.setAttribute("aria-label", "排隊中"); }
    li.appendChild(st);
    return li;
  }

  function render(jobs) {
    var ul = $("jobs"); ul.innerHTML = "";
    if (!jobs.length) { var e = el("li", "empty"); e.appendChild(icon("logo")); e.appendChild(document.createTextNode("貼上網址，按右下角派工")); ul.appendChild(e); return; }
    jobs.forEach(function (j) { ul.appendChild(card(j)); });
  }

  function refresh() {
    api("/api/jobs").then(function (r) {
      if (r.code === 401) { token = ""; try { localStorage.removeItem(KEY); } catch (e) {} show("gate"); return; }
      render(r.data.jobs || []);
    }).catch(function () {});
  }

  function lines() { return $("urls").value.split(/\s+/).map(function (s) { return s.trim(); }).filter(function (s) { return /^https?:\/\//i.test(s); }); }
  function count() { var n = lines().length; $("count").textContent = n > 1 ? "× " + n : ""; }

  function enter() { show("desk"); refresh(); if (!timer) timer = setInterval(refresh, 3000); }

  $("urls").addEventListener("input", function () { count(); msg(""); });

  $("paste").addEventListener("click", function () {
    if (!navigator.clipboard || !navigator.clipboard.readText) { $("urls").focus(); return; }
    navigator.clipboard.readText().then(function (t) {
      var v = $("urls").value.trim();
      $("urls").value = (v ? v + "\n" : "") + (t || "").trim();
      count();
    }).catch(function () { $("urls").focus(); });
  });

  $("send").addEventListener("click", function () {
    var urls = lines();
    if (!urls.length) { msg("請貼 http 開頭的網址", true); $("urls").focus(); return; }
    if ($("send").classList.contains("busy")) return;
    $("send").classList.add("busy");
    api("/api/jobs", { method: "POST", body: { mode: "auto", urls: urls } }).then(function (r) {
      if (r.code === 200) { $("urls").value = ""; count(); msg(""); refresh(); }
      else if (r.code === 401) { show("gate"); }
      else msg(r.data.error || "派工失敗", true);
    }).catch(function () { msg("連不上家裡電腦", true); })
      .then(function () { $("send").classList.remove("busy"); });
  });

  if (!ORIGIN && location.hostname.indexOf("github.io") !== -1) {
    show("gate"); net(false);
  } else if (token) {
    enter();
  } else {
    show("gate");
    api("/api/health").catch(function () {});
  }
})();
