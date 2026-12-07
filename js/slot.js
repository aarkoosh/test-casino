/* Shared 3-reel engine. Expects window.SLOT_CONFIG and js/wallet.js loaded first.
 *
 * The machine look (cabinet, figures) comes from the page's own CSS file.
 * This script only builds the markup, runs a finite spin that lands each
 * reel on a pre-chosen figure, and settles the bet. It sets no colors.
 *
 * SLOT_CONFIG = {
 *   figures: [ { fig: 1..5, name: 'Burst', mult: 25, weight: 5 }, ... ]
 * }
 */
(function () {
  'use strict';

  var cfg = window.SLOT_CONFIG;
  var FIG_ORDER = [1, 2, 3, 4, 5]; /* strip pattern, matches the pen's five figures */
  var REPEATS = 8;                 /* figures per strip = 40 */
  var REELS = 3;
  var DURATIONS = [600, 700, 800]; /* the pen's staggered timing */
  var DELAYS = [0, 100, 200];
  var SETTLE = 150;                /* buffer after the last reel stops */

  var reducedMotion = window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var machineEl = document.getElementById('machine');
  var spinBtn = document.getElementById('spin-btn');
  var resultEl = document.getElementById('result');
  var betButtons = document.querySelectorAll('[data-bet]');
  var paytableRows = document.getElementById('paytable-rows');

  var byFig = {};
  cfg.figures.forEach(function (f) { byFig[f.fig] = f; });

  var strips = [];
  var current = [];   /* figure id currently shown per reel */
  var spinning = false;
  var bet = 25;

  /* ---------- build machine ---------- */

  var wrapper = document.createElement('div');
  wrapper.className = 'wrapper';
  for (var r = 0; r < REELS; r++) {
    var slot = document.createElement('div');
    slot.className = 'slot';
    var strip = document.createElement('div');
    strip.className = 'strip';
    for (var rep = 0; rep < REPEATS; rep++) {
      for (var i = 0; i < FIG_ORDER.length; i++) {
        var fig = document.createElement('div');
        fig.className = 'figure fig-' + FIG_ORDER[i];
        strip.appendChild(fig);
      }
    }
    slot.appendChild(strip);
    wrapper.appendChild(slot);
    strips.push(strip);
    current.push(FIG_ORDER[Math.floor(Math.random() * FIG_ORDER.length)]);
  }
  var payline = document.createElement('div');
  payline.className = 'payline';
  wrapper.appendChild(payline);
  machineEl.appendChild(wrapper);

  /* ---------- geometry ---------- */

  function figureHeight() {
    /* layout height; getBoundingClientRect would be distorted by the cabinet's rotateX */
    return parseFloat(getComputedStyle(strips[0].firstElementChild).height);
  }

  function offsetFor(index) {
    /* translateY that centers strip figure `index` in the window */
    var figH = figureHeight();
    var winH = wrapper.clientHeight;
    return -(index * figH) + (winH - figH) / 2;
  }

  function placeAt(reel, stripIndex, animate, duration, delay) {
    var strip = strips[reel];
    if (animate) {
      strip.style.transition = 'transform ' + duration + 'ms cubic-bezier(0.12, 0.65, 0.15, 1) ' + delay + 'ms';
    } else {
      strip.style.transition = 'none';
    }
    strip.style.transform = 'translateY(' + offsetFor(stripIndex) + 'px)';
  }

  function indexIn(repeat, figId) {
    return repeat * FIG_ORDER.length + FIG_ORDER.indexOf(figId);
  }

  /* park each reel on its starting figure */
  function parkAll() {
    for (var r = 0; r < REELS; r++) {
      placeAt(r, indexIn(1, current[r]), false);
    }
  }

  /* ---------- odds ---------- */

  var totalWeight = cfg.figures.reduce(function (sum, f) { return sum + f.weight; }, 0);

  function weightedPick() {
    var roll = Math.random() * totalWeight;
    for (var i = 0; i < cfg.figures.length; i++) {
      roll -= cfg.figures[i].weight;
      if (roll < 0) return cfg.figures[i].fig;
    }
    return cfg.figures[cfg.figures.length - 1].fig;
  }

  /* ---------- UI state ---------- */

  function setResult(text, cls) {
    resultEl.textContent = text;
    resultEl.className = 'result-line' + (cls ? ' ' + cls : '');
  }

  function refreshControls() {
    var balance = Wallet.get();
    spinBtn.disabled = spinning || balance < bet;
    for (var i = 0; i < betButtons.length; i++) {
      var b = betButtons[i];
      b.classList.toggle('selected', parseInt(b.dataset.bet, 10) === bet);
      b.disabled = spinning;
    }
    if (!spinning && balance === 0) {
      setResult('Out of credits — press Reset to refill.', 'blocked');
    } else if (!spinning && balance < bet) {
      setResult('Balance too low for a ' + bet + ' credit bet.', 'blocked');
    } else if (!spinning && resultEl.classList.contains('blocked')) {
      setResult('Place a bet and spin.');
    }
  }

  /* ---------- spin ---------- */

  function spin() {
    if (spinning) return;
    if (!Wallet.spend(bet)) {
      refreshControls();
      return;
    }
    spinning = true;
    wrapper.classList.remove('win');
    setResult('Spinning\u2026');
    refreshControls();

    var results = [];
    for (var r = 0; r < REELS; r++) results.push(weightedPick());

    var lastEnd = 0;
    for (r = 0; r < REELS; r++) {
      var target = indexIn(REPEATS - 2, results[r]);
      if (reducedMotion) {
        placeAt(r, indexIn(1, results[r]), false);
      } else {
        /* restart from the top of the strip on the same figure, then travel down */
        placeAt(r, indexIn(0, current[r]), false);
        /* force reflow so the jump is not animated */
        void strips[r].offsetHeight;
        placeAt(r, target, true, DURATIONS[r], DELAYS[r]);
        lastEnd = Math.max(lastEnd, DURATIONS[r] + DELAYS[r]);
      }
    }
    current = results;

    setTimeout(function () { settle(results); }, reducedMotion ? 60 : lastEnd + SETTLE);
  }

  function settle(results) {
    spinning = false;
    var win = results[0] === results[1] && results[1] === results[2];
    if (win) {
      var figure = byFig[results[0]];
      var payout = bet * figure.mult;
      Wallet.add(payout);
      wrapper.classList.add('win');
      setResult('Three ' + figure.name + '! +' + payout.toLocaleString() + ' credits', 'win');
    } else {
      setResult('No match \u2014 lost ' + bet + ' credits.', 'lose');
    }
    refreshControls();
  }

  /* ---------- paytable ---------- */

  cfg.figures.forEach(function (f) {
    var row = document.createElement('div');
    row.className = 'pt-row';
    row.innerHTML =
      '<span class="pt-swatch"><span class="figure fig-' + f.fig + '"></span></span>' +
      '<span class="pt-name">Three ' + f.name + '</span>' +
      '<span class="pt-mult">' + f.mult + '\u00d7 bet</span>';
    paytableRows.appendChild(row);
  });

  /* ---------- wire up ---------- */

  for (var i = 0; i < betButtons.length; i++) {
    betButtons[i].addEventListener('click', function () {
      if (spinning) return;
      bet = parseInt(this.dataset.bet, 10);
      refreshControls();
    });
  }

  spinBtn.addEventListener('click', spin);
  document.addEventListener('wallet:change', function () {
    if (!spinning) refreshControls();
  });

  parkAll();
  setResult('Place a bet and spin.');
  refreshControls();

  /* keep parked reels centered if the window resizes */
  window.addEventListener('resize', function () {
    if (!spinning) parkAll();
  });
})();
