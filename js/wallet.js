/* Shared play-money wallet. Classic script so pages work when opened as files. */
(function () {
  'use strict';

  var KEY = 'play-credits';
  var START = 1000;

  function read() {
    var raw = null;
    try {
      raw = localStorage.getItem(KEY);
    } catch (e) {
      /* storage unavailable: fall back to in-memory */
    }
    var value = parseInt(raw, 10);
    if (isNaN(value) || value < 0) {
      value = START;
      write(value);
    }
    return value;
  }

  var memory = START;

  function write(value) {
    memory = value;
    try {
      localStorage.setItem(KEY, String(value));
    } catch (e) {
      /* keep the in-memory value */
    }
  }

  function get() {
    try {
      return read();
    } catch (e) {
      return memory;
    }
  }

  function set(value) {
    write(value);
    render();
    document.dispatchEvent(new CustomEvent('wallet:change', { detail: { balance: value } }));
  }

  function add(amount) {
    set(get() + amount);
  }

  function spend(amount) {
    var balance = get();
    if (amount > balance) return false;
    set(balance - amount);
    return true;
  }

  function reset() {
    set(START);
  }

  function render() {
    var balance = get();
    var els = document.querySelectorAll('[data-balance]');
    for (var i = 0; i < els.length; i++) {
      els[i].textContent = balance.toLocaleString();
    }
  }

  function bind() {
    render();
    var buttons = document.querySelectorAll('[data-reset]');
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].addEventListener('click', function () {
        if (confirm('Reset your balance to ' + START.toLocaleString() + ' credits?')) {
          reset();
        }
      });
    }
  }

  /* Back/forward cache and tab switches: keep the number in sync. */
  window.addEventListener('pageshow', render);

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bind);
  } else {
    bind();
  }

  window.Wallet = {
    get: get,
    add: add,
    spend: spend,
    reset: reset,
    render: render,
    START: START
  };
})();
