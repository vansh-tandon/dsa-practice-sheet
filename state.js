/* One person's ticks, notes and added lists, kept in their own browser. Works as a browser global and in Node tests.
 * One storage key per question, so two open tabs don't overwrite each other's questions. */
(function (root, factory) {
  var api = factory(typeof require === "function" ? require("./lists.js") : root.BlankLists);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.BlankState = api;
})(typeof self !== "undefined" ? self : this, function (Lists) {
  "use strict";
  var ROOT = "dsa-blank:";
  var PREFIX = ROOT + "v1:";
  var LIST = ROOT + "list:";
  var CURRENT = ROOT + "current";
  var APP = "dsa-practice-sheet";
  var ID = /^[a-z0-9-]{1,200}$/;
  var MAX_NOTE = 100000;

  function clean(r) {
    if (!r || typeof r !== "object") return null;
    return { name: String(r.name || "").slice(0, 300), done: r.done === true, note: typeof r.note === "string" ? r.note : "" };
  }
  function same(a, b) { return a.done === b.done && a.note === b.note; }

  function makeState(storage) {
    var unsaved = Object.create(null); // what couldn't be written, so it at least survives until the tab closes

    // unsaved[key] is a JSON string, or null for "deleted".
    function raw(key) {
      if (key in unsaved) return unsaved[key];
      try { return storage.getItem(key); } catch (e) { return null; }
    }
    function put(key, text) {
      try {
        if (text == null) storage.removeItem(key); else storage.setItem(key, text);
        delete unsaved[key];
        return true;
      } catch (e) { unsaved[key] = text; return false; }
    }
    function json(key) { try { return JSON.parse(raw(key)); } catch (e) { return null; } }
    function keys(prefix) {
      var out = Object.create(null);
      try {
        for (var i = 0; i < storage.length; i++) { var k = storage.key(i); if (k.indexOf(prefix) === 0) out[k] = true; }
      } catch (e) { /* storage blocked */ }
      Object.keys(unsaved).forEach(function (k) { if (k.indexOf(prefix) === 0) out[k] = true; });
      return Object.keys(out).filter(function (k) { return raw(k) != null; });
    }
    function read(id) { return clean(json(PREFIX + id)); }
    function encode(rec) { return rec.done || rec.note ? JSON.stringify(rec) : null; }
    function write(id, rec) { return put(PREFIX + id, encode(rec)); }
    function get(id) { return read(id) || { name: "", done: false, note: "" }; }

    function all() {
      var out = Object.create(null);
      keys(PREFIX).forEach(function (k) {
        var id = k.slice(PREFIX.length), rec = read(id);
        if (rec) out[id] = rec;
      });
      return out;
    }

    // Oldest first: ids start with their creation time.
    function lists() {
      return keys(LIST).sort().map(function (k) { return Lists.cleanList(json(k)); }).filter(Boolean);
    }

    return {
      get: get,
      all: all,
      // Returns false if the browser refused to save.
      set: function (id, name, patch) {
        var rec = get(id);
        return write(id, { name: name, done: "done" in patch ? patch.done : rec.done, note: "note" in patch ? patch.note : rec.note });
      },
      lists: lists,
      saveList: function (list) { return put(LIST + list.id, JSON.stringify(list)); },
      removeList: function (id) { return put(LIST + id, null); },
      current: function () { return raw(CURRENT) || ""; },
      setCurrent: function (id) { put(CURRENT, id || null); },
      exportText: function (dateISO) {
        return JSON.stringify({ app: APP, version: 1, saved: dateISO, questions: all(), lists: lists() }, null, 1);
      },
      // How many questions and lists here would be replaced by this backup.
      conflicts: function (backup) {
        var mine = all(), here = Object.create(null);
        lists().forEach(function (l) { here[l.id] = JSON.stringify(l); });
        return {
          questions: Object.keys(backup.records).filter(function (id) { return mine[id] && !same(mine[id], backup.records[id]); }).length,
          lists: backup.lists.filter(function (l) { return here[l.id] && here[l.id] !== JSON.stringify(l); }).length
        };
      },
      // All or nothing: puts everything back if any write fails.
      restore: function (backup) {
        var writes = Object.keys(backup.records).map(function (id) { return [PREFIX + id, encode(backup.records[id])]; })
          .concat(backup.lists.map(function (l) { return [LIST + l.id, JSON.stringify(l)]; }));
        var undo = [];
        for (var i = 0; i < writes.length; i++) {
          undo.push([writes[i][0], raw(writes[i][0])]);
          if (!put(writes[i][0], writes[i][1])) {
            undo.reverse().forEach(function (u) { put(u[0], u[1]); });
            return false;
          }
        }
        return true;
      }
    };
  }

  function parseBackup(text) {
    var bad = { ok: false, error: "That file isn't a backup from this sheet." };
    var data;
    try { data = JSON.parse(text); } catch (e) { return bad; }
    if (!data || data.app !== APP || !data.questions || typeof data.questions !== "object") return bad;
    if (data.version !== 1) return { ok: false, error: "This backup is from a newer version of the sheet. Reload the page and try again." };
    var records = Object.create(null);
    var ids = Object.keys(data.questions);
    for (var i = 0; i < ids.length; i++) {
      var rec = clean(data.questions[ids[i]]);
      if (!ID.test(ids[i]) || !rec || rec.note.length > MAX_NOTE) return { ok: false, error: "This backup is damaged, so nothing was changed." };
      if (rec.done || rec.note) records[ids[i]] = rec;
    }
    var lists = (Array.isArray(data.lists) ? data.lists : []).map(Lists.cleanList);
    if (lists.indexOf(null) >= 0) return { ok: false, error: "This backup is damaged, so nothing was changed." };
    return { ok: true, records: records, lists: lists, count: Object.keys(records).length };
  }

  return { makeState: makeState, parseBackup: parseBackup, ROOT: ROOT, MAX_NOTE: MAX_NOTE };
});
