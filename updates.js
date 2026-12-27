/* "Study with AI": the tutor prompt, and turning the AI's update into ticks and notes.
 * An update only ever adds: it never unticks a question or replaces a note. Pure functions, no storage. */
(function (root, factory) {
  var api = factory(typeof require === "function" ? require("./lists.js") : root.BlankLists);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.BlankUpdates = api;
})(typeof self !== "undefined" ? self : this, function (Lists) {
  "use strict";
  var OTHER = { id: "l-ai", name: "Solved with AI" }; // where questions go that aren't in any list
  var MAX_NOTE = 100000;

  var PROMPT = [
    "Be my DSA tutor. My practice sheet is at the end of this message (x = done).",
    "",
    "How to teach me:",
    "- Let me pick a question, or suggest one from my sheet that isn't done.",
    "- Don't give me the answer. Ask what I'm thinking, then give one small hint at a time.",
    "- Check my code for bugs and edge cases, and ask me for the time and space complexity.",
    "- If I ask to revise, quiz me on questions I've already done.",
    "",
    "When I say \"update my sheet\", reply with one code block in exactly this format, and nothing else:",
    "",
    "- Two Sum | done",
    "> Spot it: need a pair with a given sum in an unsorted array",
    "> Idea: store each number's index in a map and look up target - current",
    "> My mistake: added the number to the map before checking it",
    "- 3Sum | practising",
    "> Stuck on: skipping duplicate triplets",
    "END 2",
    "",
    "Rules for the update:",
    "- Only include questions we worked on in this chat since the last update.",
    "- Write \"done\" only if I solved it. Otherwise write \"practising\".",
    "- Use the question's exact name from my sheet. If it isn't there, use its exact LeetCode title.",
    "- Some names in my sheet cover several problems, like \"Subsets I / II\". Use that name only if I've solved all of them. Otherwise use the LeetCode title of the one we did.",
    "- Start every note line with \">\". Keep it to 4 short lines, using only what came up in our chat.",
    "- END is followed by the number of questions.",
    "",
    "My sheet:",
    ""
  ].join("\n");

  function squash(s) { return String(s).toLowerCase().replace(/[^\p{L}\p{N}]/gu, ""); }

  /* sheet: {name, topics: [{name, items: [{name, done}]}]} */
  function promptFor(sheet) {
    return PROMPT + [sheet.name].concat(sheet.topics.map(function (t) {
      return "\n" + t.name + "\n" + t.items.map(function (i) { return "- [" + (i.done ? "x" : " ") + "] " + i.name; }).join("\n");
    })).join("\n") + "\n";
  }

  /* Text -> {entries: [{item, done, note}], ignored, expected} */
  function parse(text) {
    var out = { entries: [], ignored: [], expected: null }, entry = null;
    text.slice(0, 1000000).split(/\r?\n/).forEach(function (raw) {
      var line = raw.trim(), m;
      if (!line || /^(```|~~~)/.test(line)) return;
      if ((m = /^\**END\s+(\d+)\**\.?$/i.exec(line))) { out.expected = +m[1]; entry = null; return; }
      if ((m = /^>\s?(.*)$/.exec(line))) {
        if (entry) entry.lines.push(m[1].trim()); else if (m[1]) out.ignored.push(line.slice(0, 200));
        return;
      }
      m = /^(?:[-*•+]|\d{1,4}[.)])\s+(?:\[([ xX]?)\]\s*)?(.+)$/.exec(line);
      var done = !!m && /x/i.test(m[1] || ""), item = null;
      if (m) {
        var cells = m[2].split("|").filter(function (cell) {
          var word = cell.toLowerCase().replace(/[^a-z ]/g, "").trim();
          if (word === "done" || word === "solved") { done = true; return false; }
          return !/^(practi[sc]ing|not done|todo|to do|in progress|stuck)$/.test(word);
        });
        item = Lists.parseItem(cells.join("|"));
      }
      if (!item) { entry = null; out.ignored.push(line.slice(0, 200)); return; }
      entry = { item: item, done: done, lines: [] };
      out.entries.push(entry);
    });
    out.entries.forEach(function (e) { e.note = e.lines.join("\n").trim(); delete e.lines; });
    return out;
  }

  /* questions: [{id, name, parts: [{name, url}]}], the open list first. */
  function indexQuestions(questions) {
    var ix = { byId: Object.create(null), byName: Object.create(null), part: Object.create(null) };
    questions.forEach(function (q) {
      if (!ix.byId[q.id]) ix.byId[q.id] = q;
      if (!ix.byName[squash(q.name)]) ix.byName[squash(q.name)] = q;
      (q.parts || []).forEach(function (p) {
        [squash(p.name), p.url && Lists.questionId(OTHER.id, p)].forEach(function (k) { if (k && !ix.part[k]) ix.part[k] = q; });
      });
    });
    return ix;
  }

  /* Match each entry to a question. kind: "exact" | "part" (one piece of a combined question, so its
   * note is added but it isn't ticked) | "other" (in none of their lists). */
  function match(parsed, questions, catalog) {
    var ix = indexQuestions(questions), merged = Object.create(null), order = [];
    parsed.entries.forEach(function (e) {
      var c = Lists.check(e.item, catalog);
      var item = { name: c.name, url: c.url, difficulty: c.difficulty };
      item.id = Lists.questionId(OTHER.id, item);
      var name = squash(e.item.name);
      var q = (e.item.url && ix.byId[item.id]) || (name && ix.byName[name]) || ix.byId[item.id];
      var part = q ? null : ix.part[item.id] || (name && ix.part[name]) || null;
      var kind = q ? "exact" : part ? "part" : "other";
      var target = q || part || item;
      var key = kind + ":" + target.id;
      var note = part && e.note ? c.name + ":\n" + e.note : e.note;
      if (!merged[key]) { merged[key] = { kind: kind, id: target.id, name: target.name, said: c.name, item: item, done: false, notes: [] }; order.push(key); }
      merged[key].done = merged[key].done || e.done;
      if (note && merged[key].notes.indexOf(note) < 0) merged[key].notes.push(note);
    });
    return order.map(function (k) { return merged[k]; });
  }

  /* What would change, given get(id) -> {done, note}. Returns rows for the preview and records to save. */
  function plan(matches, get) {
    var records = Object.create(null), ticks = 0, notes = 0, tooLong = [];
    var rows = matches.map(function (m) {
      var was = records[m.id] || get(m.id);
      var tick = m.done && m.kind !== "part" && !was.done;
      var fresh = m.notes.filter(function (n) { return was.note.indexOf(n) < 0; }).join("\n\n");
      var note = fresh ? (was.note.trim() ? was.note.replace(/\s+$/, "") + "\n\n" : "") + fresh : was.note;
      if (note.length > MAX_NOTE) { tooLong.push(m.name); note = was.note; fresh = ""; }
      if (tick) ticks++;
      if (fresh) notes++;
      if (tick || fresh) records[m.id] = { name: m.name, done: was.done || tick, note: note };
      return { match: m, tick: tick, wasDone: was.done, note: fresh };
    });
    var others = matches.filter(function (m) { return m.kind === "other"; }).map(function (m) { return m.item; });
    return { rows: rows, records: records, ticks: ticks, notes: notes, tooLong: tooLong, others: others };
  }

  return { PROMPT: PROMPT, OTHER: OTHER, promptFor: promptFor, parse: parse, match: match, plan: plan };
});
