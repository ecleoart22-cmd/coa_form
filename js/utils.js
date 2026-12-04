(function (global) {
  'use strict';

  function esc(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function parseNum(val) {
    if (val === null || val === undefined) return null;
    const cleaned = String(val).replace(/[₱$,\s]/g, '').trim();
    if (!cleaned) return null;
    const num = Number(cleaned);
    return Number.isFinite(num) ? num : null;
  }

  function formatMoney(num) {
    if (num === null || num === undefined || !Number.isFinite(num)) return '';
    return num.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }

  function formatQty(num) {
    if (num === null || num === undefined || !Number.isFinite(num)) return '';
    if (Number.isInteger(num)) return num.toLocaleString('en-US');
    return num.toLocaleString('en-US', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 4,
    });
  }

  const ONES = [
    '', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE',
    'TEN', 'ELEVEN', 'TWELVE', 'THIRTEEN', 'FOURTEEN', 'FIFTEEN', 'SIXTEEN',
    'SEVENTEEN', 'EIGHTEEN', 'NINETEEN',
  ];
  const TENS = [
    '', '', 'TWENTY', 'THIRTY', 'FORTY', 'FIFTY', 'SIXTY', 'SEVENTY', 'EIGHTY', 'NINETY',
  ];
  const SCALES = ['', 'THOUSAND', 'MILLION', 'BILLION', 'TRILLION'];

  function threeDigitsToWords(n) {
    let words = [];
    const hundreds = Math.floor(n / 100);
    const rem = n % 100;
    if (hundreds > 0) {
      words.push(ONES[hundreds] + ' HUNDRED');
    }
    if (rem > 0) {
      if (rem < 20) {
        words.push(ONES[rem]);
      } else {
        const t = Math.floor(rem / 10);
        const o = rem % 10;
        words.push(TENS[t] + (o ? '-' + ONES[o] : ''));
      }
    }
    return words.join(' ');
  }

  function intToWords(num) {
    if (num === 0) return 'ZERO';
    let parts = [];
    let scaleIdx = 0;
    while (num > 0 && scaleIdx < SCALES.length) {
      const chunk = num % 1000;
      if (chunk > 0) {
        const chunkWords = threeDigitsToWords(chunk);
        parts.unshift(SCALES[scaleIdx] ? chunkWords + ' ' + SCALES[scaleIdx] : chunkWords);
      }
      num = Math.floor(num / 1000);
      scaleIdx++;
    }
    return parts.join(' ').trim();
  }

  function amountToPesoWords(amount) {
    if (amount === null || amount === undefined || !Number.isFinite(amount) || amount <= 0) {
      return '';
    }
    const rounded = Math.round(amount * 100) / 100;
    const whole = Math.floor(rounded);
    const centavos = Math.round((rounded - whole) * 100);
    const pesoWord = whole === 1 ? 'PESO' : 'PESOS';
    const wholeStr = intToWords(whole) + ' ' + pesoWord;
    if (centavos > 0) {
      const centStr = String(centavos).padStart(2, '0') + '/100';
      return wholeStr + ' AND ' + centStr + ' ONLY';
    }
    return wholeStr + ' ONLY';
  }

  function formatNumberInput(val) {
    if (val === null || val === undefined) return '';
    const raw = String(val);
    if (!raw.trim()) return '';

    const negative = /^\s*-/.test(raw);
    let cleaned = raw.replace(/[^0-9.]/g, '');
    if (!cleaned) return negative ? '-' : '';

    // Keep only the first decimal point.
    const firstDot = cleaned.indexOf('.');
    if (firstDot !== -1) {
      cleaned = cleaned.slice(0, firstDot + 1) + cleaned.slice(firstDot + 1).replace(/\./g, '');
    }

    const parts = cleaned.split('.');
    let intPart = parts[0].replace(/^0+(?=\d)/, '');
    if (!intPart) intPart = '0';
    const decPart = parts.length > 1 ? parts[1] : null;

    const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    let out = (negative ? '-' : '') + grouped;
    if (decPart !== null) out += '.' + decPart;
    return out;
  }

  function formatMoneyInput(val) {
    const n = parseNum(val);
    if (n === null) return '';
    return formatMoney(n);
  }

  function formatNumberInputWithCaret(val, caret) {
    const formatted = formatNumberInput(val);
    if (caret === null || caret === undefined || caret < 0) {
      return { value: formatted, caret: formatted.length };
    }

    const before = String(val).slice(0, caret);
    let remaining = (before.match(/[0-9.\-]/g) || []).length;
    let pos = formatted.length;
    for (let i = 0; i < formatted.length; i++) {
      if (remaining <= 0) {
        pos = i;
        break;
      }
      if (/[0-9.\-]/.test(formatted[i])) remaining -= 1;
    }

    // Keep the caret after a comma if it was there before formatting.
    if (before.endsWith(',') && formatted[pos] === ',') pos += 1;

    return { value: formatted, caret: pos };
  }

  function autoResizeTextarea(el) {
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.max(20, el.scrollHeight) + 'px';
  }

  global.GamUtils = {
    esc,
    parseNum,
    formatMoney,
    formatQty,
    formatNumberInput,
    formatNumberInputWithCaret,
    formatMoneyInput,
    amountToPesoWords,
    autoResizeTextarea,
  };
})(window);
