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
    if (which !== "desk" && chartTimer) { clearInterval(chartTimer); chartTimer = null; }
  }

  function host(u) { try { return new URL(u).hostname.replace(/^www\./, ""); } catch (e) { return u; } }
  function pct(p) { var r = /(\d+(?:\.\d+)?)\s*%/.exec(p || ""); return r ? Math.min(100, Math.round(parseFloat(r[1]))) : null; }

  function card(j, idx, nq) {
    var yt = j.mode === "youtube";
    var running = j.status === "下載中" || j.status === "上字幕" || j.status === "整理中";
    var li = el("li", "job" + (running ? " is-run" : j.status === "失敗" ? " is-bad" : ""));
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
    var acts = actions(j, idx, nq);
    if (acts) b.appendChild(acts);
    return li;
  }

  // 排隊的單可以上移、下移、刪除；結束的單可以從清單清掉。刪除要按兩下，避免誤觸。
  var armed = { id: "", until: 0 };
  function actions(j, idx, nq) {
    var queued = j.status === "排隊中";
    if (!queued && j.status !== "失敗" && j.status !== "已取消") return null;
    var row = el("div", "acts");
    function btn(name, label, fn, off) {
      var x = el("button", "act"); x.type = "button"; x.setAttribute("aria-label", label); x.appendChild(icon(name));
      if (off) x.disabled = true; else x.addEventListener("click", fn);
      row.appendChild(x); return x;
    }
    if (queued) {
      btn("up", "往前排", function () { act("/api/jobs/move", { id: j.id, delta: -1 }); }, idx === 0);
      btn("down", "往後排", function () { act("/api/jobs/move", { id: j.id, delta: 1 }); }, idx === nq - 1);
    }
    var sure = armed.id === j.id && Date.now() < armed.until;
    var del = btn("trash", queued ? "刪除這張單" : "從清單清掉", function () {
      if (armed.id === j.id && Date.now() < armed.until) { armed.id = ""; act("/api/jobs/remove", { id: j.id }); return; }
      armed = { id: j.id, until: Date.now() + 3000 }; refresh();
      setTimeout(function () { if (armed.id === j.id && Date.now() >= armed.until) { armed.id = ""; refresh(); } }, 3100);
    });
    del.className += " del" + (sure ? " sure" : "");
    if (sure) del.appendChild(document.createTextNode(queued ? "確定刪除" : "確定清掉"));
    return row;
  }

  function act(path, body) {
    gen++;
    api(path, { method: "POST", body: body }).then(function (r) {
      if (r.code === 200) { msg(""); render(r.data.jobs || []); }
      else if (r.code === 401) show("gate");
      else { msg(r.data.error || "沒有改成", true); refresh(); }
    }).catch(function () { msg("連不上家裡電腦", true); });
  }

  function render(jobs) {
    var ul = $("jobs"); ul.innerHTML = "";
    if (!jobs.length) { var e = el("li", "empty"); e.appendChild(icon("catch")); e.appendChild(document.createTextNode("貼上網址，按右下角派工")); ul.appendChild(e); return; }
    var q = jobs.filter(function (j) { return j.status === "排隊中"; });
    jobs.forEach(function (j) { ul.appendChild(card(j, q.indexOf(j), q.length)); });
  }

  // 每次改動清單就換一代；改動前發出去的查詢晚回來時丟掉，免得把舊清單畫回去。
  var gen = 0;
  function refresh() {
    var mine = gen;
    api("/api/jobs").then(function (r) {
      if (mine !== gen) return;
      if (r.code === 401) { token = ""; try { localStorage.removeItem(KEY); } catch (e) {} show("gate"); return; }
      render(r.data.jobs || []);
    }).catch(function () {});
  }

  function lines() { return $("urls").value.split(/\s+/).map(function (s) { return s.trim(); }).filter(function (s) { return /^https?:\/\//i.test(s); }); }
  function count() { var n = lines().length; $("count").textContent = n > 1 ? "× " + n : ""; }

  // 排行榜：家裡電腦定時看日、韓熱門歌曲榜，前幾名裡音樂庫還沒有的就讓按鈕亮起來；按了才派工（只做 MP3）。
  var chartTimer = null, chartData = null;
  function ago(sec) {
    if (!sec) return "還沒檢查過";
    var m = Math.round((Date.now() / 1000 - sec) / 60);
    return m < 1 ? "剛剛檢查" : m < 60 ? m + " 分鐘前檢查" : m < 1440 ? Math.round(m / 60) + " 小時前檢查" : Math.round(m / 1440) + " 天前檢查";
  }
  function loadCharts() {
    api("/api/charts").then(function (r) { if (r.code === 200) drawCharts(r.data); }).catch(function () {});
  }
  function chartAct(path, body) {
    api(path, { method: "POST", body: body || {} }).then(function (r) {
      if (r.code === 200) {
        drawCharts(r.data.charts || r.data);
        if (r.data.queued != null) { msg(r.data.queued ? "已派 " + r.data.queued + " 首（只做 MP3）" : "沒有要抓的新歌"); refresh(); }
      } else if (r.code === 401) show("gate");
      else msg(r.data.error || "沒有成功", true);
    }).catch(function () { msg("連不上家裡電腦", true); });
  }
  function drawCharts(d) {
    chartData = d;
    if (d.busy) setTimeout(loadCharts, 5000);  // 檢查要一兩分鐘，檢查中看得勤一點
    var n = d.new_total || 0, btn = $("chart-btn");
    btn.hidden = false;
    btn.classList.toggle("lit", n > 0);
    $("chart-n").hidden = !n; $("chart-n").textContent = n;
    btn.setAttribute("aria-label", n ? "排行榜有 " + n + " 首新歌" : "排行榜");
    var when = $("ch-when");
    when.textContent = d.busy ? "正在檢查…" : d.error ? ago(d.checked_at) + "；" + d.error : ago(d.checked_at) + "，前 " + (d.top || 20) + " 名";
    when.className = "ch-when" + (d.error ? " err" : "");
    var box = $("ch-list"); box.innerHTML = "";
    (d.charts || []).forEach(function (c) {
      var g = el("div", "ch-group"), head = el("div", "ch-gh");
      head.appendChild(el("span", "ch-name", c.label || c.name));
      if (c["new"].length) {
        var b = el("button", "act", "抓這 " + c["new"].length + " 首"); b.type = "button";
        b.addEventListener("click", function () { chartAct("/api/charts/fetch", { name: c.name }); });
        head.appendChild(b);
      }
      g.appendChild(head);
      if (!c["new"].length) g.appendChild(el("p", "ch-none", "都有了"));
      else {
        var ul = el("ul", "ch-songs");
        c["new"].forEach(function (s) {
          var li = el("li"); li.appendChild(el("span", "ch-rank", s.rank)); li.appendChild(el("span", "ch-t", s.title)); ul.appendChild(li);
        });
        g.appendChild(ul);
      }
      box.appendChild(g);
    });
    var all = $("ch-all");
    all.hidden = !n || (d.charts || []).filter(function (c) { return c["new"].length; }).length < 2;
    all.textContent = "全部抓 " + n + " 首";
  }
  $("chart-btn").addEventListener("click", function () {
    var open = $("charts").hidden;
    $("charts").hidden = !open; $("chart-btn").setAttribute("aria-expanded", open ? "true" : "false");
    if (open) loadCharts();
  });
  $("ch-check").addEventListener("click", function () { chartAct("/api/charts/check"); });
  $("ch-all").addEventListener("click", function () { chartAct("/api/charts/fetch", {}); });

  function enter() {
    show("desk"); refresh(); loadCharts();
    if (!timer) timer = setInterval(refresh, 3000);
    if (!chartTimer) chartTimer = setInterval(loadCharts, 60000);
  }

  $("urls").addEventListener("input", function () { count(); msg(""); dupes(null); });

  $("paste").addEventListener("click", function () {
    if (!navigator.clipboard || !navigator.clipboard.readText) { $("urls").focus(); return; }
    navigator.clipboard.readText().then(function (t) {
      var v = $("urls").value.trim();
      $("urls").value = (v ? v + "\n" : "") + (t || "").trim();
      count();
    }).catch(function () { $("urls").focus(); });
  });

  function send(urls, force) {
    if ($("send").classList.contains("busy")) return;
    $("send").classList.add("busy");
    api("/api/jobs", { method: "POST", body: { mode: "auto", urls: urls, force: !!force } }).then(function (r) {
      if (r.code === 200) { $("urls").value = ""; count(); msg(""); dupes(null); refresh(); }
      else if (r.code === 401) { show("gate"); }
      else if (r.code === 409 && r.data.dupes) { msg(""); dupes(r.data.dupes, urls); }
      else msg(r.data.error || "派工失敗", true);
    }).catch(function () { msg("連不上家裡電腦", true); })
      .then(function () { $("send").classList.remove("busy"); });
  }

  // 重複提醒：列出進過的貨，讓使用者選略過或照抓。
  function dupes(list, urls) {
    var box = $("dupes");
    if (!list) { box.hidden = true; return; }
    var ul = $("dupe-list"); ul.innerHTML = "";
    list.forEach(function (d) {
      var li = el("li");
      li.appendChild(el("span", "dupe-url", d.url.replace(/^https?:\/\/(www\.)?/i, "")));
      li.appendChild(el("span", "dupe-why", d.why));
      ul.appendChild(li);
    });
    var seen = list.map(function (d) { return d.url; });
    var rest = urls.filter(function (u) { return seen.indexOf(u) === -1; });
    $("dupe-title").textContent = rest.length ? "有 " + list.length + " 筆下載過了" : (list.length > 1 ? "這 " + list.length + " 筆都下載過了" : "這筆下載過了");
    $("dupe-skip").textContent = rest.length ? "只抓新的 " + rest.length + " 筆" : "不抓了";
    $("dupe-force").textContent = rest.length ? "全部照抓" : "仍要下載";
    $("dupe-skip").onclick = function () {
      if (rest.length) send(rest, true);
      else { $("urls").value = ""; count(); dupes(null); }
    };
    $("dupe-force").onclick = function () { send(urls, true); };
    box.hidden = false;
  }

  $("send").addEventListener("click", function () {
    var urls = lines();
    if (!urls.length) { msg("請貼 http 開頭的網址", true); $("urls").focus(); return; }
    send(urls, false);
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
