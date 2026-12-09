/*
  calendar-table.js - progressive enhancement for the BZ Calendar TABLE layout
  1. Adds a first "Artwork" column with each event's poster thumbnail.
  2. Marks rows whose tickets are sold off-site (tr.is-external -> green button).

  Data comes from each row's popup URL (/go/events/N?...&popup), or for rows
  with no ticket link the event page (/event/N/N/slug). Same-origin.
  All CSS is gated on table.is-enhanced / tr.is-external (calendar.css,
  "TABLE ENHANCEMENT" block): without this script there is zero visual change.

  ROLLBACK: remove this file's <script> tag from BZ Site-wide Settings >
  Headers & Metatags. Nothing else depends on it. See docs/deployment.md.
*/
(function () {
  'use strict';

  var MAX = 20, TIMEOUT = 8000, KEY = 'gp-cal:', TTL = 15 * 60 * 1000;

  // 1) popup URL from the tickets cell (light); 2) rows with no ticket
  // link: the event page via the name link (heavy, ~65KB, same selectors).
  function rowUrl(tr) {
    var a = tr.querySelector('td.event-tickets a.tickets[href*="/go/events/"]') ||
            tr.querySelector('a[href*="/event/"]');
    return a ? a.getAttribute('href') : null;
  }

  function cacheKey(url) {
    var m = /[?&]occurrence_id=([^&]+)/.exec(url);
    return KEY + (m ? m[1] : url);
  }

  // Entries are {v: data, t: timestamp}, valid for 15 minutes. Only rows
  // where artwork WAS found are cached, so artwork added after a visit
  // shows on the next page load.
  function readCache(k) {
    try {
      var e = JSON.parse(sessionStorage.getItem(k));
      if (e && e.v && Date.now() - e.t < TTL) return e.v;
      sessionStorage.removeItem(k);
    } catch (err) { /* storage unavailable */ }
    return null;
  }

  function writeCache(k, v) {
    if (!v.img) return;
    try { sessionStorage.setItem(k, JSON.stringify({ v: v, t: Date.now() })); } catch (e) { /* quota / private mode */ }
  }

  function lookup(url) {
    var k = cacheKey(url), hit = readCache(k);
    if (hit) return Promise.resolve(hit);
    var ctl = window.AbortController ? new AbortController() : null;
    var timer = ctl && setTimeout(function () { ctl.abort(); }, TIMEOUT);
    return fetch(url, { credentials: 'same-origin', signal: ctl && ctl.signal })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.text(); })
      .then(function (html) {
        var doc = new DOMParser().parseFromString(html, 'text/html');
        // First occurrence only: event pages can hold other .event-image
        // elements (related events).
        var root = doc.querySelector('section.solo-event-occurrence');
        var img = root && root.querySelector('.event-image img');
        var data = {
          img: img ? img.getAttribute('src') : '',
          ext: !!(root && root.querySelector('a.tickets[href^="http"]'))
        };
        writeCache(k, data);
        return data;
      })
      .finally(function () { if (timer) clearTimeout(timer); });
  }

  function apply(tr, cell, data) {
    if (data.ext) tr.classList.add('is-external');
    if (!data.img) return;
    var img = document.createElement('img');
    img.alt = '';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.onload = function () { img.classList.add('is-loaded'); };
    img.src = data.img;
    cell.appendChild(img);
  }

  function enhance(table) {
    if (table.classList.contains('is-enhanced')) return;
    var jobs = [];
    Array.prototype.forEach.call(table.querySelectorAll('tr'), function (tr) {
      var isHead = !!tr.querySelector('th');
      var cell = document.createElement(isHead ? 'th' : 'td');
      cell.className = 'event-thumb';
      if (isHead) {
        cell.innerHTML = '<span class="event-thumb__label">Artwork</span>';
      }
      tr.insertBefore(cell, tr.firstElementChild);
      if (isHead) return;
      var url = rowUrl(tr);
      if (url && jobs.length < MAX) jobs.push({ tr: tr, cell: cell, url: url });
    });
    table.classList.add('is-enhanced');

    var failed = 0;
    return Promise.all(jobs.map(function (j) {
      return lookup(j.url)
        .then(function (d) { apply(j.tr, j.cell, d); })
        .catch(function () { failed++; });
    })).then(function () {
      if (failed) console.debug('calendar-table: ' + failed + ' lookup(s) failed');
    });
  }

  function init() {
    if (!window.fetch || !window.DOMParser) return;
    var tables = document.querySelectorAll('section.calendar_feature table.table-style');
    Array.prototype.forEach.call(tables, enhance);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
