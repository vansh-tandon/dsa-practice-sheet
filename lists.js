/* Turn a pasted list (an AI's answer, or plain text, markdown, a table) into questions, and check them
 * against LeetCode's catalogue. Pure functions: browser global BlankLists, or require() in tests. */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.BlankLists = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var MAX_ITEMS = 2000, MAX_TEXT = 1000000, MAX_NAME = 200;
  var LEVEL = { easy: "Easy", e: "Easy", medium: "Medium", med: "Medium", m: "Medium", hard: "Hard", h: "Hard" };
  var LIST_ID = /^l-[a-z0-9]{1,40}$/;

  var PROMPT = [
    "Convert my DSA question list into the format below, so I can paste it into my practice sheet.",
    "",
    "Rules:",
    "- Include every question, in the same order. Don't add, skip or combine any.",
    "- Write one question per line: - Question name | link | difficulty",
    "- If it's a LeetCode problem, use its exact LeetCode title as the name.",
    "- Copy links exactly as they appear in my list. If a question has no link, leave that part empty. Never guess a link.",
    "- Difficulty is Easy, Medium or Hard. Leave it empty if my list doesn't say.",
    "- Put questions under \"## Topic\" headings. Use my list's own topics if it has them.",
    "- If you can't open a link or read a file I give you, tell me. Don't write the list from memory.",
    "- If the list is too long for one reply, stop at the end of a line and wait for me to say \"continue\".",
    "- After the very last question, write END and the total number of questions.",
    "- Put the whole answer in one code block, with nothing else.",
    "",
    "Format:",
    "# Name of the list",
    "## Arrays",
    "- Two Sum | https://leetcode.com/problems/two-sum/ | Easy",
    "- Leaders in an Array | | Easy",
    "END 2",
    "",
    "My list:",
    ""
  ].join("\n");

  function squash(s) { return String(s).toLowerCase().replace(/[^a-z0-9]/g, ""); }
  function slug(s) { return String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80); }
  function hash(s) {
    var x = 2166136261;
    for (var i = 0; i < s.length; i++) x = Math.imul(x ^ s.charCodeAt(i), 16777619);
    return (x >>> 0).toString(36);
  }

  /* Only web links get through; javascript:, data: and the like become null. */
  function webUrl(s) {
    try {
      var u = new URL(s);
      return (u.protocol === "https:" || u.protocol === "http:") && !u.username && u.href.length <= 2000 ? u.href : null;
    } catch (e) { return null; }
  }
  function leetSlug(url) {
    var m = /^https?:\/\/(?:www\.)?leetcode\.(?:com|cn)\/(?:problems|contest\/[^/]+\/problems)\/([a-z0-9-]+)/i.exec(url || "");
    return m ? m[1].toLowerCase() : null;
  }

  function indexCatalog(rows) {
    var ix = { bySlug: Object.create(null), byTitle: Object.create(null), byNum: Object.create(null), size: 0 };
    (rows || []).forEach(function (r) {
      var q = { num: r[0], title: r[1], slug: r[2], difficulty: LEVEL[r[3].toLowerCase()] };
      ix.bySlug[q.slug] = q; ix.byTitle[squash(q.title)] = q; ix.byNum[q.num] = q; ix.size++;
    });
    return ix;
  }

  /* Tick and note key. The same problem has the same key in every list, so progress carries over.
   * A question without a link can only be recognised inside its own list. */
  function questionId(listId, item) {
    var s = leetSlug(item.url);
    if (s) return "lc-" + s;
    if (item.url) return "x-" + slug(item.url.replace(/^https?:\/\/(www\.)?/, "")) + "-" + hash(item.url);
    return "n-" + listId + "-" + slug(item.name) + "-" + hash(item.name.toLowerCase());
  }

  function plain(s) { return s.replace(/\*\*|__|`/g, "").replace(/\s+/g, " ").trim(); }

  /* One line -> {name, url, difficulty, num} or null. */
  function parseItem(line) {
    var url = null, name = "", num = null, difficulty = "";
    line = line.replace(/\[([^\]]*)\]\(\s*<?([^\s)>]+)>?[^)]*\)/g, function (_, label, href) {
      if (!url) url = webUrl(href);
      return /^https?:/i.test(label) ? " " : label;
    });
    line = line.replace(/<?(https?:\/\/[^\s|<>]+)>?/gi, function (_, href) {
      if (!url) url = webUrl(href.replace(/[),.;]+$/, ""));
      return " ";
    });
    line.split(/\||\t/).map(plain).forEach(function (cell) {
      var level = LEVEL[cell.toLowerCase()];
      if (level) { difficulty = difficulty || level; return; }
      if (!name && /[^\d\s.#)(-]/.test(cell)) name = cell;
    });
    var tail = /\s*(?:[-–—:,]\s*|[[(]\s*)(easy|medium|hard)\s*[\])]?\s*$/i.exec(name);
    if (tail) { difficulty = difficulty || LEVEL[tail[1].toLowerCase()]; name = name.slice(0, tail.index); }
    name = name.replace(/^\(?\d{1,4}[.)]\s+/, "");
    var lc = /^(?:lc|leetcode)\s*#?\s*(\d+)\s*[-–—·:.)]*\s*/i.exec(name);
    if (lc) { num = +lc[1]; name = name.slice(lc[0].length); }
    name = name.replace(/[\s\-–—:·]+$/, "").slice(0, MAX_NAME).trim();
    return name || url || num ? { name: name, url: url, difficulty: difficulty, num: num } : null;
  }

  /* Text -> {name, topics: [{name, items}], ignored: [line], expected: n|null, tooLong} */
  function parse(text, ix) {
    var out = { name: "", topics: [], ignored: [], expected: null, tooLong: false };
    var topic = null, count = 0;
    if (text.length > MAX_TEXT) { out.tooLong = true; return out; }
    function setTopic(n) {
      n = plain(n).replace(/:$/, "").slice(0, MAX_NAME) || "Questions";
      topic = out.topics.filter(function (t) { return t.name === n; })[0];
      if (!topic) { topic = { name: n, items: [] }; out.topics.push(topic); }
    }
    text.split(/\r?\n/).forEach(function (raw) {
      var line = raw.trim(), m;
      if (!line || /^(```|~~~)/.test(line) || /^[-*_=\s]{3,}$/.test(line) || /^\|?[\s:|-]+\|?$/.test(line)) return;
      if ((m = /^\**END\s+(\d+)\**\.?$/i.exec(line))) { out.expected = +m[1]; return; }
      if ((m = /^(#{1,6})\s+(.+)$/.exec(line))) {
        if (m[1].length === 1 && !out.name && !count) out.name = plain(m[2]).slice(0, MAX_NAME); else setTopic(m[2]);
        return;
      }
      if ((m = /^\*\*([^*|]+)\*\*:?$/.exec(line)) || (m = /^([^|]{2,60}):$/.exec(line))) {
        if (!/https?:/.test(line) && !ix.byTitle[squash(m[1])]) { setTopic(m[1]); return; }
      }
      var table = line[0] === "|";
      var body = table ? line.replace(/^\||\|$/g, "") : line;
      var bullet = /^(?:[-*•+]|\(?\d{1,4}[.)])\s+/.test(line);
      body = body.replace(/^[-*•+]\s+/, "").replace(/^\[[ xX]?\]\s*/, "");
      var item = parseItem(body);
      var header = table && item && !item.url && /^(problem|question|name|title|topic|problem name|question name)$/i.test(item.name);
      if (header) return;
      // A bare line counts only if it is clearly a question; anything else is the AI chatting.
      var sure = item && (item.url || bullet || table || /\|/.test(body) || item.num || ix.byTitle[squash(item.name)]);
      if (!sure) { out.ignored.push(line.slice(0, 200)); return; }
      if (count >= MAX_ITEMS) { out.tooLong = true; return; }
      if (!topic) setTopic("Questions");
      topic.items.push(item);
      count++;
    });
    out.topics = out.topics.filter(function (t) { return t.items.length; });
    return out;
  }

  /* Fill and check links. Never guesses: a name must match a LeetCode title exactly (ignoring case,
   * spaces and punctuation). check: "ok" | "unchecked" | "mismatch" | "none". */
  function check(item, ix) {
    var s = leetSlug(item.url);
    var byName = ix.byTitle[squash(item.name)] || null;
    var q = s ? ix.bySlug[s] : !item.url ? byName || ix.byNum[item.num] || null : null;
    var status = "none";
    if (q) status = s && byName && byName !== q ? "mismatch" : "ok";
    else if (item.url) status = s ? "unchecked" : "ok";
    return {
      name: item.name || (q && q.title) || (s ? s.replace(/-/g, " ") : item.url ? item.url.replace(/^https?:\/\/(www\.)?/, "").slice(0, MAX_NAME) : "LeetCode " + item.num),
      url: q ? "https://leetcode.com/problems/" + q.slug + "/" : item.url,
      difficulty: item.difficulty || (q && q.difficulty) || "",
      check: status
    };
  }

  /* Pasted text -> everything the preview needs. `ids` are assigned for listId; repeats are dropped. */
  function prepare(text, listId, ix) {
    var p = parse(text, ix), seen = Object.create(null);
    var r = { name: p.name, topics: [], total: 0, found: 0, repeats: [], ignored: p.ignored, expected: p.expected,
      tooLong: p.tooLong, linked: 0, noLink: [], unchecked: [], mismatch: [] };
    p.topics.forEach(function (t) {
      var items = [];
      t.items.forEach(function (raw) {
        r.found++;
        var c = check(raw, ix);
        var item = { id: "", name: c.name, url: c.url, difficulty: c.difficulty };
        item.id = questionId(listId, item);
        if (seen[item.id]) { r.repeats.push(c.name); return; }
        seen[item.id] = true;
        if (c.url) r.linked++;
        if (c.check === "none") r.noLink.push(c.name);
        else if (c.check !== "ok") r[c.check].push(c.name);
        items.push(item);
      });
      if (items.length) r.topics.push({ name: t.name, items: items });
      r.total += items.length;
    });
    return r;
  }

  function countOf(list) { return list.topics.reduce(function (n, t) { return n + t.items.length; }, 0); }

  /* Add topics to an existing list, skipping questions it already has. */
  function merge(list, topics) {
    var out = JSON.parse(JSON.stringify(list)), have = Object.create(null), added = 0;
    out.topics.forEach(function (t) { t.items.forEach(function (i) { have[i.id] = true; }); });
    topics.forEach(function (t) {
      var fresh = t.items.filter(function (i) { return !have[i.id]; });
      if (!fresh.length) return;
      var into = out.topics.filter(function (o) { return o.name === t.name; })[0];
      if (!into) { into = { name: t.name, items: [] }; out.topics.push(into); }
      fresh.forEach(function (i) { have[i.id] = true; into.items.push(i); added++; });
    });
    return { list: out, added: added };
  }

  /* The same text format the AI writes, for editing a list or sending it to a friend. */
  function toText(list) {
    var safe = function (s) { return s.replace(/\|/g, "/"); };
    return ["# " + list.name].concat(list.topics.map(function (t) {
      return "## " + t.name + "\n" + t.items.map(function (i) {
        return "- " + [safe(i.name), (i.url || "").replace(/\|/g, "%7C"), i.difficulty].join(" | ").replace(/[\s|]+$/, "");
      }).join("\n");
    })).join("\n") + "\nEND " + countOf(list) + "\n";
  }

  /* Rebuild a stored or restored list from known-good fields only; null if it isn't one. */
  function cleanList(l) {
    if (!l || typeof l !== "object" || !LIST_ID.test(l.id) || typeof l.name !== "string" || !Array.isArray(l.topics)) return null;
    var str = function (s) { return typeof s === "string" ? s.slice(0, MAX_NAME) : ""; };
    var seen = Object.create(null), n = 0;
    var topics = l.topics.map(function (t) {
      return { name: str(t && t.name) || "Questions", items: (t && Array.isArray(t.items) ? t.items : []).map(function (i) {
        if (!i || !str(i.name)) return null;
        var item = { id: "", name: str(i.name), url: typeof i.url === "string" ? webUrl(i.url) : null,
          difficulty: LEVEL[String(i.difficulty).toLowerCase()] || "" };
        item.id = questionId(l.id, item);
        if (seen[item.id] || ++n > MAX_ITEMS) return null;
        seen[item.id] = true;
        return item;
      }).filter(Boolean) };
    }).filter(function (t) { return t.items.length; });
    return n ? { id: l.id, name: str(l.name) || "My list", topics: topics } : null;
  }

  function newId() { return "l-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }

  return { PROMPT: PROMPT, parseItem: parseItem, check: check, MAX_ITEMS: MAX_ITEMS, indexCatalog: indexCatalog, parse: parse, prepare: prepare, merge: merge,
    toText: toText, cleanList: cleanList, countOf: countOf, questionId: questionId, webUrl: webUrl, newId: newId };
});
