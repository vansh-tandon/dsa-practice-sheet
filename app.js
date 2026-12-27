/* Blank DSA sheet. The starter list comes from data.js. Ticks, notes and lists people add live only in
 * this browser (state.js). lists.js reads pasted lists; catalog.js (loaded on demand) checks their links.
 * All text goes through textContent: notes and restored backups are never treated as HTML. */
(function () {
  "use strict";
  var D = window.BLANK, L = window.SheetLogic, B = window.BlankState, T = window.BlankLists, U = window.BlankUpdates;
  var storage = null;
  try { storage = window.localStorage; } catch (e) { /* blocked: state.js reports failed saves */ }
  var state = B.makeState(storage);
  var app = document.getElementById("app");
  var warning = document.getElementById("warning");
  var ui = { filter: "all", open: {}, notes: {}, topic: "all", shown: {}, pick: null, seen: [], stale: false, draft: "", target: "new", flash: "", update: "" };

  function h(tag, attrs, kids) {
    var el = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === "text") el.textContent = v;
      else if (k === "class") el.className = v;
      else if (k.slice(0, 2) === "on") el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? "" : v);
    });
    [].concat(kids || []).forEach(function (c) { if (c) el.append(c); });
    return el;
  }
  function link(url, text, about) {
    return url ? h("a", { href: url, target: "_blank", rel: "noopener", "aria-label": text + ": " + about, text: text + " ↗" }) : null;
  }
  function save(id, name, patch) { return report(state.set(id, name, patch)); }
  function report(ok) {
    warning.hidden = ok;
    if (!ok) warning.textContent = "This browser isn't saving your changes. Private browsing or full storage can cause this. Download a backup before you close the page.";
    return ok;
  }

  /* The starter list and added lists, in one shape for the Sheet view. */
  var STARTER = { id: "", name: "Starter roadmap", topics: D.topics };
  function added(list) {
    return { id: list.id, name: list.name, source: list, topics: list.topics.map(function (t, n) {
      return { id: list.id + "/" + n, name: t.name, sections: [{ name: "", items: t.items.map(function (i) {
        return { id: i.id, name: i.name, difficulty: i.difficulty, links: [{ label: "", url: i.url, video: null }] };
      }) }] };
    }) };
  }
  function itemsOf(list) {
    var out = [];
    list.topics.forEach(function (t) { t.sections.forEach(function (s) { out = out.concat(s.items); }); });
    return out;
  }
  function currentList() {
    var id = state.current();
    var found = state.lists().filter(function (l) { return l.id === id; })[0];
    return found ? added(found) : STARTER;
  }
  function known() {
    var out = Object.create(null);
    [STARTER].concat(state.lists().map(added)).forEach(function (l) { itemsOf(l).forEach(function (i) { out[i.id] = true; }); });
    D.twists.items.forEach(function (t) { out[t.id] = true; });
    return out;
  }
  function plural(n, word) { return n + " " + word + (n === 1 ? "" : "s"); }
  // For questions without a link: a search, never a guessed address.
  function searchUrl(name) { return "https://www.google.com/search?q=" + encodeURIComponent(name + " DSA problem"); }

  var catalog = null; // promise of the LeetCode index; an empty index if it can't be loaded
  function loadCatalog() {
    return catalog = catalog || new Promise(function (done) {
      var s = h("script", { src: document.body.dataset.src, onload: function () { done(T.indexCatalog(window.DSA_CATALOG)); },
        onerror: function () { catalog = null; done(T.indexCatalog([])); } });
      document.head.append(s);
    });
  }

  function summary(ids, noun) {
    var text = h("span", { class: "big num" }), fill = h("i");
    var el = h("section", { class: "summary" }, [
      h("div", {}, [text, h("span", { class: "muted", text: " " + noun })]), h("div", { class: "bar" }, fill)]);
    el.update = function () {
      var done = ids.filter(function (id) { return state.get(id).done; }).length;
      text.textContent = done + " / " + ids.length;
      fill.style.width = (ids.length ? done / ids.length * 100 : 0) + "%";
    };
    el.update();
    return el;
  }

  /* One question: tick, links, notes. q = {id, name, label, links, extra} */
  function question(q, onTick) {
    var rec = state.get(q.id);
    var single = q.links.length === 1 ? q.links[0] : null;
    var box = h("div", { class: "q-more" });
    var noteBtn = h("button", { type: "button", class: "skip", "aria-label": "Notes: " + q.name, onclick: function () {
      ui.notes[q.id] = !ui.notes[q.id];
      drawNote();
      if (ui.notes[q.id]) box.querySelector("textarea").focus();
    } });
    function drawNote() {
      var open = !!ui.notes[q.id];
      noteBtn.setAttribute("aria-expanded", String(open));
      noteBtn.textContent = open ? "Close notes" : state.get(q.id).note ? "Notes ●" : "Add notes";
      box.hidden = !open;
      if (!open) { box.replaceChildren(); return; }
      var ta = h("textarea", { class: "typed", maxlength: B.MAX_NOTE, "aria-label": "Notes for " + q.name,
        placeholder: "Your notes. They save as you type.", oninput: function () { save(q.id, q.name, { note: ta.value }); } });
      ta.value = state.get(q.id).note;
      box.replaceChildren(ta);
    }
    drawNote();
    var tick = h("input", { type: "checkbox", onchange: function (e) {
      save(q.id, q.name, { done: e.target.checked });
      onTick();
    } });
    tick.checked = rec.done;
    return h("div", { class: "q" }, [
      h("div", { class: "q-head" }, [
        h("label", { class: "q-name" }, [tick, h("span", { text: q.label || q.name })]),
        h("div", { class: "q-links" }, [q.meta || (q.difficulty ? h("span", { class: "diff-" + q.difficulty, text: q.difficulty }) : null),
          single && (single.url ? link(single.url, "Problem", q.name) : single.video ? null : link(searchUrl(q.name), "Search", q.name)), single && link(single.video, "Video", q.name), noteBtn])
      ]),
      single ? null : h("div", { class: "q-parts" }, q.links.map(function (l) {
        return h("div", {}, [h("span", { class: "muted", text: l.label }), link(l.url, "Problem", l.label), link(l.video, "Video", l.label)]);
      })),
      q.extra, box
    ]);
  }

  function chips(label, options, current, choose) {
    return h("div", { class: "chips", role: "group", "aria-label": label }, options.map(function (o) {
      return h("button", { type: "button", class: "chip", "aria-pressed": String(o[0] === current), text: o[1], onclick: function () {
        choose(o[0]); render();
        var again = [].find.call(app.querySelectorAll(".chip"), function (c) { return c.textContent === o[1]; });
        if (again) again.focus();
      } });
    }));
  }

  function choose(id) { state.setCurrent(id); ui.filter = "all"; }

  function listPicker(list) {
    var select = h("select", { class: "pick-list", "aria-label": "Choose a list", onchange: function () {
      ui.flash = ""; choose(select.value); render(); app.querySelector(".pick-list").focus();
    } }, [STARTER].concat(state.lists()).map(function (l) { return h("option", { value: l.id, text: l.name }); }));
    select.value = list.id;
    var msg = h("span", { class: "small muted", role: "status" });
    return h("div", { class: "list-bar" }, [select, h("a", { href: "#add", class: "small", text: "+ Add a list", onclick: function () { ui.target = "new"; ui.draft = ""; } })].concat(!list.source ? [] : [
      h("button", { type: "button", class: "skip", text: "Edit", onclick: function () {
        ui.draft = T.toText(list.source); ui.target = "replace:" + list.id; location.hash = "add";
      } }),
      h("button", { type: "button", class: "skip", text: "Copy to share", onclick: function () { copy(T.toText(list.source), msg, "Copied. Your friend can paste it under Add list."); } }),
      h("button", { type: "button", class: "skip", text: "Delete", onclick: function () {
        if (!window.confirm("Delete \"" + list.name + "\"? Your ticks and notes are kept.")) return;
        if (!report(state.removeList(list.id))) return;
        choose(""); ui.flash = "Deleted \"" + list.name + "\"."; render();
      } }), msg]));
  }

  function copy(text, msg, done) {
    function fail() { msg.textContent = "Copying was blocked. Select the text and copy it yourself."; showText(); }
    function showText() {
      var ta = h("textarea", { class: "typed", readonly: true, "aria-label": "Text to copy" });
      ta.value = text; msg.after(ta); ta.select();
    }
    try { navigator.clipboard.writeText(text).then(function () { msg.textContent = done; }, fail); } catch (e) { fail(); }
  }

  function viewAdd() {
    loadCatalog();
    var lists = state.lists();
    var editing = ui.target.indexOf("replace:") === 0 && lists.filter(function (l) { return "replace:" + l.id === ui.target; })[0];
    if (!editing && ui.target !== "new" && !lists.some(function (l) { return l.id === ui.target; })) ui.target = "new";
    var promptMsg = h("p", { class: "small", role: "status" });
    var preview = h("div", { "aria-live": "polite" });
    var ta = h("textarea", { class: "typed paste", id: "paste", placeholder: "# My list\n## Arrays\n- Two Sum | https://leetcode.com/problems/two-sum/ | Easy",
      oninput: function () { ui.draft = ta.value; preview.replaceChildren(); } });
    ta.value = ui.draft;

    function fold(title, names) {
      return names.length ? h("details", { class: "small" }, [h("summary", { text: title }),
        h("ul", {}, names.slice(0, 100).map(function (n) { return h("li", { text: n }); })),
        names.length > 100 ? h("p", { class: "muted", text: "and " + (names.length - 100) + " more" }) : null]) : null;
    }
    function show(ix) {
      var id = editing ? editing.id : ui.target === "new" ? T.newId() : ui.target;
      var r = T.prepare(ta.value, id, ix);
      if (!r.total) {
        preview.replaceChildren(h("p", { class: "save-warning", text: r.tooLong ? "That's too much text for one list." :
          "No questions found. Put one question on each line, starting with a dash, or use the prompt above with an AI." }));
        return;
      }
      var into = !editing && ui.target !== "new" ? lists.filter(function (l) { return l.id === ui.target; })[0] : null;
      var name = h("input", { class: "auth-input", id: "list-name", maxlength: 200, value: r.name || (editing ? editing.name : "My list") });
      var short = r.expected != null && r.expected !== r.found;
      preview.replaceChildren.apply(preview, [
        h("h2", { text: plural(r.total, "question") + " in " + plural(r.topics.length, "topic") }),
        short ? h("p", { class: "save-warning", text: "The list says it has " + r.expected + " questions, but " + r.found + " were found. " +
          (r.found < r.expected ? "The AI's answer may have been cut off. Ask it to continue, and paste the rest below what's here." : "Check it for extra lines.") }) : null,
        r.tooLong ? h("p", { class: "save-warning", text: "Only the first " + T.MAX_ITEMS + " questions fit in one list." }) : null,
        ix.size ? null : h("p", { class: "save-warning", text: "The LeetCode catalogue didn't load, so links weren't checked or filled in. Reload the page to try again." }),
        h("p", { class: "small", text: r.linked + " of " + r.total + " have a problem link. The rest get a search link." }),
        fold(plural(r.unchecked.length, "LeetCode link") + " not in our copy of LeetCode: possibly made up by the AI, or very new", ix.size ? r.unchecked : []),
        fold(plural(r.mismatch.length, "question") + " where the name and link are different LeetCode problems", r.mismatch),
        fold(plural(r.noLink.length, "question") + " without a link", r.noLink),
        fold(plural(r.repeats.length, "repeated question") + " left out", r.repeats),
        fold(plural(r.ignored.length, "line") + " that didn't look like questions", r.ignored),
        h("div", { class: "topic preview" }, r.topics.map(function (t) {
          return h("details", {}, [h("summary", {}, [t.name + " ", h("span", { class: "muted small", text: "(" + t.items.length + ")" })]),
            h("ul", { class: "small" }, t.items.map(function (i) {
              return h("li", {}, [i.url ? h("a", { href: i.url, target: "_blank", rel: "noopener", text: i.name }) : i.name,
                i.difficulty ? h("span", { class: "diff-" + i.difficulty, text: " " + i.difficulty }) : null]);
            }))]);
        })),
        into ? null : h("div", {}, [h("label", { for: "list-name", class: "small", text: "List name" }), name]),
        h("button", { type: "button", class: "primary", id: "confirm-add", style: "margin-top:10px", text: editing ? "Save changes" : into ? "Add to " + into.name : "Add this list", onclick: function () {
          var list, note;
          if (into) {
            var m = T.merge(into, r.topics);
            if (T.countOf(m.list) > T.MAX_ITEMS) { promptMsg.textContent = ""; preview.append(h("p", { class: "save-warning", text: "That list would be over " + T.MAX_ITEMS + " questions. Add these as a new list instead." })); return; }
            list = m.list; note = "Added " + plural(m.added, "new question") + ".";
          } else {
            list = { id: id, name: name.value.trim() || "My list", topics: r.topics };
            note = editing ? "Saved." : "Added " + plural(r.total, "question") + ".";
          }
          if (!report(state.saveList(list))) note = "This list isn't saved: it will be gone when you close the page.";
          choose(list.id); ui.draft = ""; ui.target = "new"; ui.flash = note; location.hash = "sheet";
        } })
      ].filter(Boolean));
    }
    var target = h("select", { class: "pick-list", id: "target", onchange: function () { ui.target = target.value; preview.replaceChildren(); } },
      [h("option", { value: "new", text: "A new list" })].concat(lists.map(function (l) { return h("option", { value: l.id, text: l.name }); })));
    if (!editing) target.value = ui.target;

    return (editing ? [
      h("h1", { text: "Edit " + editing.name }),
      h("p", { class: "muted small", text: "Add, remove, rename or reorder lines, then check it. Ticks and notes stay with questions that keep their link, or their name if they have no link." }),
    ] : [
      h("h1", { text: "Add your own list" }),
      h("p", { class: "muted small", text: "Any DSA list works: a sheet, a PDF, a screenshot or a page of links." }),
      h("h2", { text: "1. Give your list to an AI" }),
      h("p", { class: "small", text: "Copy this prompt into ChatGPT, Claude, Gemini or any other AI, then paste or attach your list after it. If your list is already one question per line, skip to step 2." }),
      h("button", { type: "button", class: "primary", text: "Copy prompt", onclick: function () { copy(T.PROMPT, promptMsg, "Copied. Paste it into your AI, then add your list."); } }),
      promptMsg,
      h("details", { class: "small" }, [h("summary", { text: "See the prompt" }), h("pre", { class: "plain", text: T.PROMPT })]),
      h("h2", { text: "2. Paste the answer here" })
    ]).concat([
      h("label", { for: "paste", class: "small", text: editing ? "Questions" : "The AI's answer, or your own list" }), ta,
      editing || !lists.length ? null : h("p", { class: "small" }, [h("label", { for: "target", text: "Add to " }), target]),
      h("div", { class: "check-row" }, [
        h("button", { type: "button", class: "primary", id: "check", text: "Check list", onclick: function () { loadCatalog().then(show); } }),
        editing ? h("button", { type: "button", class: "skip", text: "Cancel", onclick: function () { ui.draft = ""; ui.target = "new"; location.hash = "sheet"; } }) : null
      ]), preview
    ]);
  }

  // Every question in every list, the open list first, for matching an AI's update.
  function allQuestions() {
    var open = currentList();
    return [open, STARTER].concat(state.lists().map(added)).reduce(function (out, l) {
      return out.concat(itemsOf(l).map(function (i) {
        return { id: i.id, name: i.name, parts: i.links.length > 1 ? i.links.map(function (p) { return { name: p.label, url: p.url }; }) : [] };
      }));
    }, []).concat(D.twists.items.map(function (t) { return { id: t.id, name: t.name }; }));
  }

  function viewAI() {
    loadCatalog();
    var list = currentList();
    var msg = h("p", { class: "small", role: "status", text: ui.flash });
    var preview = h("div", { "aria-live": "polite" });
    var ta = h("textarea", { class: "typed paste", id: "update", placeholder: "- Two Sum | done\n> Idea: store each number's index in a map", oninput: function () {
      ui.update = ta.value; preview.replaceChildren();
    } });
    ta.value = ui.update;

    function lines(title, names) {
      return names.length ? h("details", { class: "small" }, [h("summary", { text: title }), h("ul", {}, names.map(function (n) { return h("li", { text: n }); }))]) : null;
    }
    function show(ix) {
      var parsed = U.parse(ta.value);
      var matches = U.match(parsed, allQuestions(), ix);
      var p = U.plan(matches, state.get);
      if (!matches.length) {
        preview.replaceChildren(h("p", { class: "save-warning", text: "No questions found. Ask your AI to \"update my sheet\" again, using the format in the study prompt." }));
        return;
      }
      var n = parsed.entries.length, changes = Object.keys(p.records).length;
      preview.replaceChildren.apply(preview, [
        h("h2", { text: changes ? plural(p.ticks, "new tick") + " and " + plural(p.notes, "new note") : "Your sheet is already up to date" }),
        parsed.expected != null && parsed.expected !== n ? h("p", { class: "save-warning", text: "The AI says it wrote " + plural(parsed.expected, "question") + ", but " + n + " were found. Check that you copied all of it." }) : null,
        p.others.length ? h("p", { class: "small", text: plural(p.others.length, "question") + " not in any of your lists will go in a list called \"" + U.OTHER.name + "\"." }) : null,
        p.tooLong.length ? h("p", { class: "save-warning", text: "These notes are full, so nothing was added to them: " + p.tooLong.join(", ") + "." }) : null,
        h("div", { class: "topic preview" }, p.rows.map(function (r) {
          var m = r.match;
          var status = r.tick ? "Will be ticked" : r.wasDone ? "Already ticked" : m.kind === "part" && m.done ? "Not ticked: \"" + m.said + "\" is only one part of this question" : "Not ticked: still practising";
          return h("div", { class: "q" }, [h("div", { text: (r.tick || r.wasDone ? "✓ " : "") + m.name }), h("div", { class: "small muted", text: status }),
            r.note ? h("div", { class: "small old-note", text: r.note }) : null]);
        })),
        lines(plural(parsed.ignored.length, "line") + " left out", parsed.ignored),
        changes || p.others.length ? h("button", { type: "button", class: "primary", id: "confirm-update", text: "Update my sheet", onclick: function () {
          var now = U.plan(matches, state.get); // another tab may have changed something since the preview
          var lists = [];
          if (now.others.length) {
            var other = state.lists().filter(function (l) { return l.id === U.OTHER.id; })[0] || { id: U.OTHER.id, name: U.OTHER.name, topics: [] };
            var m = T.merge(other, [{ name: "Questions", items: now.others }]);
            if (m.added) lists = [m.list];
          }
          if (!state.restore({ records: now.records, lists: lists })) { report(false); return; }
          report(true);
          ui.update = "";
          ui.flash = "Your sheet is updated: " + plural(now.ticks, "new tick") + " and " + plural(now.notes, "new note") + ".";
          render(); app.querySelector("[role=status]").scrollIntoView({ block: "center" });
        } }) : null
      ].filter(Boolean));
    }

    return [
      h("h1", { text: "Study with AI" }),
      h("p", { class: "muted small", text: "Talk to your AI, paste its update here, and your ticks and notes fill in." }),
      msg,
      h("h2", { text: "1. Start a study session" }),
      h("p", { class: "small", text: "Paste this prompt into ChatGPT, Claude, Gemini or any other AI. It includes the questions in \"" + list.name + "\" and which ones you've ticked, but not your notes." }),
      h("button", { type: "button", class: "primary", text: "Copy study prompt", onclick: function () {
        copy(U.promptFor({ name: list.name, topics: list.topics.map(function (t) {
          return { name: t.name, items: t.sections.reduce(function (o, s) { return o.concat(s.items); }, []).map(function (i) { return { name: i.name, done: state.get(i.id).done }; }) };
        }) }), msg, "Copied. Paste it into your AI and start solving.");
      } }),
      h("details", { class: "small" }, [h("summary", { text: "See the prompt" }), h("pre", { class: "plain", text: U.PROMPT + "(your questions)" })]),
      h("h2", { text: "2. Update your sheet" }),
      h("p", { class: "small", text: "When you finish, tell your AI \"update my sheet\" and paste its reply here. This never unticks a question or replaces your notes." }),
      h("label", { for: "update", class: "small", text: "The AI's update" }), ta,
      h("div", { class: "check-row" }, h("button", { type: "button", class: "primary", id: "check-update", text: "Check update", onclick: function () { loadCatalog().then(show); } })),
      preview
    ];
  }

  function viewSheet() {
    var list = currentList();
    var total = summary(itemsOf(list).map(function (i) { return i.id; }), "done");
    var shown = 0;
    var topics = list.topics.map(function (t) {
      var ids = [];
      t.sections.forEach(function (s) { s.items.forEach(function (i) { ids.push(i.id); }); });
      var count = h("span", { class: "muted num small" });
      function tally() { count.textContent = ids.filter(function (id) { return state.get(id).done; }).length + "/" + ids.length; }
      function onTick() { tally(); total.update(); }
      tally();
      var sections = t.sections.map(function (s) {
        return { name: s.name, items: s.items.filter(function (i) {
          var r = state.get(i.id);
          return ui.filter === "all" || (ui.filter === "todo" ? !r.done : !!r.note);
        }) };
      }).filter(function (s) { return s.items.length; });
      if (!sections.length) return null;
      shown++;
      var body = h("div", { class: "topic-body" });
      var head = h("button", { type: "button", class: "topic-head", onclick: function () { ui.open[t.id] = !isOpen(); draw(); } },
        [h("span", { class: "topic-name", text: t.name }), count]);
      function isOpen() { return ui.open[t.id] == null ? ui.filter === "notes" : ui.open[t.id]; }
      function draw() {
        head.setAttribute("aria-expanded", String(isOpen()));
        body.hidden = !isOpen();
        body.replaceChildren.apply(body, !isOpen() ? [] : sections.map(function (s) {
          return h("div", {}, [s.name ? h("div", { class: "sub", text: s.name }) : null].concat(
            s.items.map(function (i) { return question(i, onTick); })));
        }));
      }
      draw();
      return h("div", { class: "topic" }, [head, body]);
    });
    return [
      h("h1", { text: list.name }),
      listPicker(list),
      ui.flash ? h("p", { class: "small", role: "status", text: ui.flash }) : null,
      h("p", { class: "muted small", text: "Tick questions and write notes as you go. Everything saves in this browser only, so download a backup now and then." }),
      total,
      chips("Filter questions", [["all", "All"], ["todo", "To do"], ["notes", "With notes"]], ui.filter, function (v) { ui.filter = v; }),
      h("div", { class: "topics" }, topics),
      shown ? null : h("p", { class: "empty", text: ui.filter === "notes" ? "You haven't written any notes yet." : "Everything is done." })
    ];
  }

  function twistRow(t, hideTopic, onTick) {
    var extra = h("div", { class: "q-more" });
    var btn = h("button", { type: "button", class: "skip", onclick: function () { ui.shown[t.num] = !ui.shown[t.num]; draw(); } });
    function draw() {
      var open = !!ui.shown[t.num];
      btn.textContent = open ? "Hide related problem" : "Show related problem";
      btn.setAttribute("aria-expanded", String(open));
      extra.replaceChildren.apply(extra, [btn].concat(!open ? [] : [
        h("div", { text: "Related: " + t.from.map(function (p) { return p.name; }).join(" + ") }),
        h("div", { text: "What changes: " + t.twist }),
        hideTopic ? h("div", { class: "muted", text: "Topic: " + t.topic }) : null].filter(Boolean)));
    }
    draw();
    return question({ id: t.id, name: t.name, label: t.num + " · " + t.name, extra: extra, links: [{ url: t.url }],
      meta: h("span", { class: "diff-" + t.difficulty, text: t.difficulty }) }, onTick);
  }

  function viewTwists() {
    var tw = D.twists;
    var total = summary(tw.items.map(function (t) { return t.id; }), "done");
    // Offer only twists whose related questions are ticked: the twist is meant to build on them.
    var ready = tw.items.filter(function (t) {
      return t.from.length && t.from.every(function (p) { return p.id && state.get(p.id).done; });
    }).map(function (t) { return { num: t.num, t: t, done: state.get(t.id).done }; });
    var canPick = ready.some(function (r) { return !r.done; });
    var pickBtn = h("button", { type: "button", class: "primary", id: "pick", disabled: !canPick, text: ui.pick ? "Another one" : "Pick one for me", onclick: function () {
      ui.pick = L.pickTwist(ready, tw.start, ui.seen, Math.random).t;
      ui.seen = ui.seen.filter(function (n) { return n !== ui.pick.num; }).concat(ui.pick.num);
      ui.shown[ui.pick.num] = false;
      render();
      document.getElementById("pick").focus();
    } });
    var names = L.twistTopics(tw.items);
    return [
      h("h1", { text: "Twists" }),
      h("p", { class: "muted small", text: "Each one changes something about a question in the starter roadmap. Try it for 25 minutes before you look at the related problem." }),
      total,
      h("div", { class: "check-row", style: "margin-bottom:10px" }, [pickBtn, canPick ? null :
        h("span", { class: "muted small", text: ready.length ? "You've done every twist that's ready. Tick more questions in the starter roadmap to unlock others." : "Tick questions in the starter roadmap, and this will pick twists that build on them." })]),
      ui.pick ? h("div", { class: "topic", style: "padding:0 12px;margin-bottom:12px" }, twistRow(ui.pick, true, render)) : null,
      chips("Filter twists by topic", [["all", "All"]].concat(names.map(function (n) { return [n, n]; })), ui.topic, function (v) { ui.topic = v; })
    ].concat(names.filter(function (n) { return ui.topic === "all" || ui.topic === n; }).map(function (n) {
      return h("div", {}, [h("div", { class: "sub", text: n })].concat(tw.items.filter(function (t) { return t.topic === n; })
        .map(function (t) { return twistRow(t, false, total.update); })));
    }));
  }

  function viewBackup() {
    var msg = h("p", { class: "small", role: "status" });
    var file = h("input", { type: "file", accept: "application/json,.json", id: "restore", onchange: function () {
      var f = file.files[0];
      if (!f) return;
      f.text().then(function (text) {
        var b = B.parseBackup(text);
        file.value = "";
        if (!b.ok) { msg.textContent = b.error; return; }
        var n = state.conflicts(b);
        var what = [n.questions ? plural(n.questions, "question") : "", n.lists ? plural(n.lists, "list") : ""].filter(Boolean).join(" and ");
        if (what && !window.confirm("The backup has different versions of " + what + ". Replace what's here with the backup?")) {
          msg.textContent = "Nothing was changed."; return;
        }
        var ok = state.restore(b);
        render();
        app.querySelector("[role=status]").textContent = ok ? "Restored " + plural(b.count, "question") + (b.lists.length ? " and " + plural(b.lists.length, "list") : "") + "." : "This browser couldn't save the backup, so nothing was changed.";
      }, function () { msg.textContent = "That file couldn't be read."; });
    } });
    var all = state.all(), here = known();
    var old = Object.keys(all).filter(function (id) { return !here[id] && all[id].note; });
    return [
      h("h1", { text: "Backup" }),
      h("p", { text: "Your ticks, notes and lists are saved only in this browser, on this device. No one else can see them, including whoever sent you this link." }),
      h("p", { class: "muted", text: "Clearing browsing data deletes them. Safari may also delete them if you don't open this page for a week of use. To switch devices, download a backup here and restore it there." }),
      h("h2", { text: "Download" }),
      h("button", { type: "button", class: "primary", text: "Download backup", onclick: function () {
        var today = L.localISO(new Date());
        var url = URL.createObjectURL(new Blob([state.exportText(today)], { type: "application/json" }));
        var a = h("a", { href: url, download: "dsa-sheet-backup-" + today + ".json" });
        document.body.append(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
        msg.textContent = "Backup downloaded.";
      } }),
      h("h2", { text: "Restore" }),
      h("p", { class: "muted small", text: "Questions and lists that aren't in the backup stay as they are." }),
      h("label", { for: "restore", class: "small", text: "Choose a backup file" }), h("div", {}, file),
      msg
    ].concat(old.length ? [h("h2", { text: "Older notes" }),
      h("p", { class: "muted small", text: "These questions aren't in any of your lists any more. Copy anything you want to keep." })].concat(old.map(function (id) {
      return h("div", { class: "q" }, [h("div", { text: all[id].name || id }), h("div", { class: "small old-note", text: all[id].note })]);
    })) : []);
  }

  var views = { sheet: viewSheet, twists: viewTwists, add: viewAdd, ai: viewAI, backup: viewBackup };
  function render() {
    var name = location.hash.slice(1);
    if (!Object.prototype.hasOwnProperty.call(views, name)) name = "sheet";
    document.querySelectorAll(".seg a").forEach(function (a) {
      if (a.dataset.view === name) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
    app.replaceChildren.apply(app, views[name]().filter(Boolean));
  }
  window.addEventListener("hashchange", function () { if (location.hash !== "#sheet") ui.flash = ""; render(); window.scrollTo(0, 0); });
  // Another tab changed something: refresh, but never while someone is typing here.
  window.addEventListener("storage", function (e) {
    if (e.key !== null && e.key.indexOf(B.ROOT) !== 0) return;
    if (document.activeElement && document.activeElement.tagName === "TEXTAREA") ui.stale = true; else render();
  });
  app.addEventListener("focusout", function (e) {
    if (ui.stale && e.target.tagName === "TEXTAREA") { ui.stale = false; setTimeout(render, 0); }
  });
  render();
})();
