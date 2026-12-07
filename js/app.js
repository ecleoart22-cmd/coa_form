(function (global) {
  'use strict';

  const STORAGE_KEY_STATES = 'gam_forms_states_v1';
  const STORAGE_KEY_DRAFTS = 'gam_forms_drafts_v1';
  const STORAGE_KEY_DEFAULTS = 'gam_forms_defaults_v1';
  const STORAGE_KEY_ACTIVE = 'gam_forms_active_id_v1';
  const STORAGE_KEY_LOCKED = 'gam_forms_locked_v1';
  const STORAGE_KEY_SAMPLE_SEEDED = 'gam_forms_rci_2026_06_seeded_v1';

  const KEPT_FORM_IDS = ['appendix61', 'appendix60', 'appendix32'];
  const DASHBOARD_FORM_IDS = KEPT_FORM_IDS;
  const formsList = (global.GAM_FORMS || []).filter((f) => KEPT_FORM_IDS.indexOf(f.id) !== -1);
  const sampleMap = global.GAM_SAMPLE_DATA || {};
  const sampleRecords = global.GAM_SAMPLE_RECORDS || [];
  const { autoResizeTextarea, esc, formatNumberInputWithCaret, formatMoneyInput } = global.GamUtils;

  const els = {
    sidebar: document.getElementById('sidebar'),
    formNav: document.getElementById('formNav'),
    availableFormsLabel: document.getElementById('availableFormsLabel'),
    openSidebarBtn: document.getElementById('openSidebarBtn'),
    closeSidebarBtn: document.getElementById('closeSidebarBtn'),
    toolbarAppendix: document.getElementById('toolbarAppendix'),
    toolbarTitle: document.getElementById('toolbarTitle'),
    saveIndicator: document.getElementById('saveIndicator'),
    dbStatusBadge: document.getElementById('dbStatusBadge'),
    pdfLockBadge: document.getElementById('pdfLockBadge'),
    paperSizeSelect: document.getElementById('paperSizeSelect'),
    orientationSelect: document.getElementById('orientationSelect'),
    autoCalcToggle: document.getElementById('autoCalcToggle'),
    loadSampleBtn: document.getElementById('loadSampleBtn'),
    saveRecordBtn: document.getElementById('saveRecordBtn'),
    recordsBtn: document.getElementById('recordsBtn'),
    recordsCount: document.getElementById('recordsCount'),
    sideRecordsBtn: document.getElementById('sideRecordsBtn'),
    sideRecordsCount: document.getElementById('sideRecordsCount'),
    sideLoadSampleBtn: document.getElementById('sideLoadSampleBtn'),
    sideSaveRecordBtn: document.getElementById('sideSaveRecordBtn'),
    sidePrintBtn: document.getElementById('sidePrintBtn'),
    exportJsonBtn: document.getElementById('exportJsonBtn'),
    importJsonBtn: document.getElementById('importJsonBtn'),
    importFileInput: document.getElementById('importFileInput'),
    clearFormBtn: document.getElementById('clearFormBtn'),
    unlockEditBtn: document.getElementById('unlockEditBtn'),
    printPdfBtn: document.getElementById('printPdfBtn'),
    statusBar: document.getElementById('statusBar'),
    toastBanner: document.getElementById('toastBanner'),
    paperSheet: document.getElementById('paperSheet'),
    formContainer: document.getElementById('formContainer'),
    dynamicPageStyle: document.getElementById('dynamic-page-style'),
    globalEntityName: document.getElementById('globalEntityName'),
    globalFundCluster: document.getElementById('globalFundCluster'),
    applyDefaultsBtn: document.getElementById('applyDefaultsBtn'),
    recordsModal: document.getElementById('recordsModal'),
    recordsModalSub: document.getElementById('recordsModalSub'),
    closeRecordsModalBtn: document.getElementById('closeRecordsModalBtn'),
    recordLabelInput: document.getElementById('recordLabelInput'),
    updateRecordBtn: document.getElementById('updateRecordBtn'),
    saveNewRecordBtn: document.getElementById('saveNewRecordBtn'),
    recordsSearchInput: document.getElementById('recordsSearchInput'),
    recordsFilterSelect: document.getElementById('recordsFilterSelect'),
    seedDbBtn: document.getElementById('seedDbBtn'),
    recordsList: document.getElementById('recordsList'),
  };

  let appState = {
    activeFormId: 'dashboard',
    autoCalc: true,
    statesByForm: {},
    defaults: { entityName: '', fundCluster: '' },
    localDrafts: [],
    pagePrefsByForm: {},
    lockedByForm: {},
    dbConnected: false,
    dbRecords: [],
    loadedRecordByForm: {},
  };

  function safeJsonParse(raw, fallback) {
    try {
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  let toastTimer = null;
  function showToast(message, tone) {
    els.toastBanner.textContent = message;
    els.toastBanner.className = 'toast-banner no-print toast-' + (tone || 'ok');
    els.toastBanner.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toastBanner.hidden = true;
    }, 3200);
  }

  function stateHasEntries(state) {
    if (!state || typeof state !== 'object') return false;
    const collections = ['items', 'accountingRows'];
    for (let c = 0; c < collections.length; c++) {
      const rows = state[collections[c]];
      if (Array.isArray(rows) && rows.some((row) => Object.values(row || {}).some((v) => String(v || '').trim() !== ''))) {
        return true;
      }
    }
    const keys = [
      'reportNo', 'poNo', 'prNo', 'dvNo', 'jevNo', 'serialNo',
      'uacsCode', 'glCode', 'itemCode', 'stockNo',
      'supplier', 'payee', 'claimantName', 'accountOf',
    ];
    return keys.some((key) => String(state[key] || '').trim() !== '');
  }

  function loadStorage() {
    appState.defaults = safeJsonParse(localStorage.getItem(STORAGE_KEY_DEFAULTS), {
      entityName: '',
      fundCluster: '',
    });
    appState.statesByForm = safeJsonParse(localStorage.getItem(STORAGE_KEY_STATES), {});
    appState.localDrafts = safeJsonParse(localStorage.getItem(STORAGE_KEY_DRAFTS), []);
    appState.lockedByForm = safeJsonParse(localStorage.getItem(STORAGE_KEY_LOCKED), {});
    delete appState.statesByForm.appendix35;
    delete appState.lockedByForm.appendix35;
    const savedActive = localStorage.getItem(STORAGE_KEY_ACTIVE);
    if (savedActive && (savedActive === 'dashboard' || getFormDef(savedActive))) {
      appState.activeFormId = savedActive;
    }

    formsList.forEach((def) => {
      const existing = appState.statesByForm[def.id];
      const hasEntries = existing && stateHasEntries(existing);
      if ((!existing || !hasEntries) && sampleMap[def.id]) {
        appState.statesByForm[def.id] = mergeSampleIntoState(def, sampleMap[def.id]);
      }
    });

    if (!localStorage.getItem(STORAGE_KEY_SAMPLE_SEEDED) && sampleRecords.length) {
      seedLocalSampleRecords({ silent: true });
    }

    els.globalEntityName.value = appState.defaults.entityName || '';
    els.globalFundCluster.value = appState.defaults.fundCluster || '';
  }

  function seedLocalSampleRecords(options) {
    const silent = Boolean(options && options.silent);
    const existingKeys = new Set(
      appState.localDrafts.map((d) => String(d.formId || '') + '|' + String(d.name || ''))
    );
    let added = 0;
    for (let i = sampleRecords.length - 1; i >= 0; i--) {
      const rec = sampleRecords[i];
      const def = getFormDef(rec.formId);
      if (!def) continue;
      const key = def.id + '|' + rec.label;
      if (existingKeys.has(key)) continue;
      existingKeys.add(key);
      appState.localDrafts.unshift({
        name: rec.label,
        formId: def.id,
        savedAt: rec.savedAt || '06/2026',
        data: mergeSampleIntoState(def, rec.data),
      });
      added++;
    }
    try {
      localStorage.setItem(STORAGE_KEY_SAMPLE_SEEDED, '1');
    } catch (_) {}
    if (added > 0) {
      persistLocalDrafts();
    }
    if (!silent) {
      showToast(
        added > 0
          ? 'Added ' + added + ' June 2026 sample record(s) to Records.'
          : 'All June 2026 sample records are already loaded.',
        'ok'
      );
    }
    return added;
  }

  function mergeSampleIntoState(def, sample) {
    const fresh = def.createInitialState(appState.defaults);
    const itemCount = Array.isArray(fresh.items) ? fresh.items.length : 0;
    const accountingRowCount = Array.isArray(fresh.accountingRows) ? fresh.accountingRows.length : 0;
    const merged = Object.assign(fresh, clone(sample));
    if (Array.isArray(sample.items)) {
      merged.items = clone(sample.items);
      while (merged.items.length < itemCount) {
        merged.items.push(def.rowFactory());
      }
    }
    if (Array.isArray(sample.accountingRows)) {
      merged.accountingRows = clone(sample.accountingRows);
      while (merged.accountingRows.length < accountingRowCount) {
        merged.accountingRows.push(def.accountingRowFactory());
      }
    }
    if (typeof def.recalculate === 'function') {
      def.recalculate(merged);
    }
    return merged;
  }

  let persistTimer = null;

  function writeStatesNow() {
    try {
      localStorage.setItem(STORAGE_KEY_STATES, JSON.stringify(appState.statesByForm));
      localStorage.setItem(STORAGE_KEY_ACTIVE, appState.activeFormId);
      localStorage.setItem(STORAGE_KEY_LOCKED, JSON.stringify(appState.lockedByForm));
      flashSaved();
    } catch (_) {}
  }

  function flushStatePersistence() {
    if (persistTimer) {
      clearTimeout(persistTimer);
      persistTimer = null;
    }
    writeStatesNow();
  }

  function persistStates(options) {
    const debounce = Boolean(options && options.debounce);
    if (!debounce) {
      if (persistTimer) {
        clearTimeout(persistTimer);
        persistTimer = null;
      }
      writeStatesNow();
      return;
    }
    // Typing can fire dozens of times per second; write localStorage once the
    // keystrokes settle instead of serializing every form on every key.
    clearTimeout(persistTimer);
    persistTimer = setTimeout(() => {
      persistTimer = null;
      writeStatesNow();
    }, 200);
  }

  global.addEventListener('pagehide', flushStatePersistence);

  function persistDefaults() {
    try {
      localStorage.setItem(STORAGE_KEY_DEFAULTS, JSON.stringify(appState.defaults));
    } catch (_) {}
  }

  function persistLocalDrafts() {
    try {
      localStorage.setItem(STORAGE_KEY_DRAFTS, JSON.stringify(appState.localDrafts));
      updateRecordsBadge();
    } catch (_) {}
  }

  let saveTimer = null;
  function flashSaved(label) {
    els.saveIndicator.textContent = label || 'Saved';
    els.saveIndicator.style.opacity = '1';
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      els.saveIndicator.style.opacity = '0.85';
    }, 1200);
  }

  function getFormDef(id) {
    return formsList.find((f) => f.id === id);
  }

  function getActiveFormDef() {
    if (appState.activeFormId === 'dashboard') {
      return {
        id: 'dashboard',
        appendix: 'Overview',
        title: 'Dashboard',
        category: 'System',
        defaultPaper: 'A4',
        defaultOrientation: 'portrait',
        createInitialState: () => ({}),
        render: () => '',
      };
    }
    return getFormDef(appState.activeFormId);
  }

  function getActiveState() {
    const def = getActiveFormDef();
    if (!appState.statesByForm[def.id]) {
      appState.statesByForm[def.id] = def.createInitialState(appState.defaults);
    }
    return appState.statesByForm[def.id];
  }

  function isCurrentFormLocked() {
    return Boolean(appState.lockedByForm[appState.activeFormId]);
  }

  function applyPdfLockState() {
    const locked = isCurrentFormLocked();
    els.paperSheet.classList.toggle('pdf-locked-sheet', locked);
    els.pdfLockBadge.hidden = !locked;
    els.unlockEditBtn.hidden = false;
    els.unlockEditBtn.textContent = locked ? 'Unlock to Edit' : 'Lock';
    els.unlockEditBtn.title = locked ? 'Unlock form to resume editing' : 'Lock form as read-only / for PDF export';

    els.loadSampleBtn.disabled = locked;
    els.importJsonBtn.disabled = locked;
    els.clearFormBtn.disabled = locked;
    els.applyDefaultsBtn.disabled = locked;
    els.autoCalcToggle.disabled = locked;

    const fields = els.formContainer.querySelectorAll('input, textarea, select, button');
    fields.forEach((el) => {
      if (locked) {
        el.setAttribute('data-was-disabled', el.disabled ? '1' : '0');
        el.disabled = true;
        if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
          el.readOnly = true;
        }
      } else {
        if (el.getAttribute('data-was-disabled') !== '1' && !el.classList.contains('computed-field')) {
          el.disabled = false;
          el.readOnly = false;
        }
      }
    });
  }

  function getByPath(obj, path) {
    const parts = path.split('.');
    let cur = obj;
    for (let i = 0; i < parts.length; i++) {
      if (cur === null || cur === undefined) return undefined;
      cur = cur[parts[i]];
    }
    return cur;
  }

  function setByPath(obj, path, value) {
    const parts = path.split('.');
    let cur = obj;
    for (let i = 0; i < parts.length - 1; i++) {
      if (cur[parts[i]] === undefined) return;
      cur = cur[parts[i]];
    }
    cur[parts[parts.length - 1]] = value;
  }

  let navBuilt = false;

  function renderNav() {
    if (!navBuilt) {
      els.formNav.innerHTML =
        '<button type="button" class="nav-item" data-form-id="dashboard">' +
        '<div class="nav-item-main">' +
        '<span class="nav-item-title">Dashboard</span>' +
        '<span class="nav-item-sub">Overview</span>' +
        '</div>' +
        '<span class="nav-appx">HOME</span>' +
        '</button>' +
        formsList.filter((f) => DASHBOARD_FORM_IDS.indexOf(f.id) !== -1)
          .map((form) => {
            return (
              '<button type="button" class="nav-item" data-form-id="' + form.id + '">' +
              '<div class="nav-item-main">' +
              '<span class="nav-item-title">' + form.title + '</span>' +
              '<span class="nav-item-sub">' + form.category + '</span>' +
              '</div>' +
              '<span class="nav-appx">' + form.appendix.replace('Appendix ', 'App. ') + '</span>' +
              '</button>'
            );
          })
          .join('');
      navBuilt = true;
    }

    els.formNav.querySelectorAll('[data-form-id]').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-form-id') === appState.activeFormId);
    });

    if (els.availableFormsLabel) {
      els.availableFormsLabel.textContent = 'Available Forms (' + formsList.length + ')';
    }
  }

  function populateFilterDropdown() {
    els.recordsFilterSelect.innerHTML =
      '<option value="">All Forms</option>' +
      formsList
        .map((f) => '<option value="' + f.id + '">' + esc(f.appendix + ' — ' + f.title) + '</option>')
        .join('');
  }

  function updatePageSetup() {
    const def = getActiveFormDef();
    const prefs = appState.pagePrefsByForm[def.id] || {
      paper: def.defaultPaper || 'A4',
      orientation: def.defaultOrientation || 'portrait',
    };
    appState.pagePrefsByForm[def.id] = prefs;

    els.paperSizeSelect.value = prefs.paper;
    els.orientationSelect.value = prefs.orientation;
    els.paperSheet.setAttribute('data-paper', prefs.paper);
    els.paperSheet.setAttribute('data-orientation', prefs.orientation);

    // margin:0 removes browser date/title/URL headers-footers from the printed PDF.
    // .paper-sheet padding provides the printable margin instead.
    els.dynamicPageStyle.textContent =
      '@page { size: ' + prefs.paper + ' ' + prefs.orientation + '; margin: 0; }' +
      '@media print { body { margin: 0 !important; background: #fff !important; } .paper-sheet, .paper-sheet.appendix61-sheet { margin: 0 auto !important; box-shadow: none !important; border: none !important; padding: 12mm 14mm !important; box-sizing: border-box !important; } }';
  }

  function updateStatusBar(status) {
    if (!status) {
      els.statusBar.hidden = true;
      els.statusBar.textContent = '';
      return;
    }
    els.statusBar.hidden = false;
    els.statusBar.className = 'status-bar no-print status-' + (status.type || 'info');
    els.statusBar.textContent = status.text;
  }

  function updateSaveButtonLabel() {
    const loaded = appState.loadedRecordByForm[appState.activeFormId];
    if (appState.dbConnected && loaded && loaded.id) {
      els.saveRecordBtn.textContent = 'Update #' + loaded.id;
      els.saveRecordBtn.title = 'Update loaded MySQL record: ' + loaded.label;
    } else {
      els.saveRecordBtn.textContent = appState.dbConnected ? 'Save to DB' : 'Save';
      els.saveRecordBtn.title = appState.dbConnected
        ? 'Save current form to MySQL (coa_gam_system)'
        : 'Save current form as local draft';
    }
  }

  function resizeAllTextareas() {
    const areas = els.formContainer.querySelectorAll('textarea.f-textarea');
    areas.forEach(autoResizeTextarea);
  }

  function renderDashboard() {
    els.paperSheet.classList.add('dashboard-mode');
    els.toolbarAppendix.textContent = 'Overview';
    els.toolbarTitle.textContent = 'Dashboard';
    updatePageSetup();
    updateSaveButtonLabel();
    renderNav();

    els.formContainer.innerHTML = buildDashboardHtml();

    updateStatusBar(null);
    resizeAllTextareas();
    applyPdfLockState();
  }

  const FORM_VISUALS = {
    appendix61: {
      accent: 'blue',
      desc: 'Issue purchase orders with supplier details, itemized costs, and signatories.',
      icon:
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/>' +
        '<path d="M14 3v5h5"/><path d="M9 12h6"/><path d="M9 16h6"/></svg>',
    },
    appendix60: {
      accent: 'violet',
      desc: 'Prepare purchase requests with item specifications, quantities, and estimated costs.',
      icon:
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M9 4h6a1 1 0 0 1 1 1v1H8V5a1 1 0 0 1 1-1z"/>' +
        '<path d="M8 6H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-2"/>' +
        '<path d="M8 12h8"/><path d="M8 16h5"/></svg>',
    },
    appendix32: {
      accent: 'emerald',
      desc: 'Process disbursement vouchers with payee details, accounting entries, and approvals.',
      icon:
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' +
        '<rect x="2.5" y="5" width="19" height="14" rx="2.5"/>' +
        '<path d="M2.5 10h19"/><path d="M6 15h4"/></svg>',
    },
  };

  function getFormVisual(id) {
    return FORM_VISUALS[id] || { accent: 'slate', desc: '', icon: '' };
  }

  const STAT_ICONS = {
    forms:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M12 3 3 7.5 12 12l9-4.5L12 3z"/><path d="m3 12 9 4.5 9-4.5"/><path d="m3 16.5 9 4.5 9-4.5"/></svg>',
    records:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
      '<ellipse cx="12" cy="5.5" rx="7.5" ry="3"/><path d="M4.5 5.5v6c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3v-6"/>' +
      '<path d="M4.5 11.5v6c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3v-6"/></svg>',
    storage:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
      '<rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="13" width="18" height="7" rx="2"/>' +
      '<path d="M7 7.5h.01"/><path d="M7 16.5h.01"/></svg>',
    pdf:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M12 3 5 6v5c0 4.4 3 8.3 7 10 4-1.7 7-5.6 7-10V6l-7-3z"/><path d="m9 12 2 2 4-4"/></svg>',
  };

  function dashStat(label, value, tone, sub, icon) {
    return (
      '<div class="dash-stat dash-stat-' + tone + '">' +
      '<span class="dash-stat-icon">' + (icon || '') + '</span>' +
      '<div class="dash-stat-body">' +
      '<div class="dash-stat-value">' + esc(String(value)) + '</div>' +
      '<div class="dash-stat-label">' + esc(label) + '</div>' +
      (sub ? '<div class="dash-stat-sub">' + esc(sub) + '</div>' : '') +
      '</div>' +
      '</div>'
    );
  }

  function buildDashboardHtml() {
    const visibleForms = formsList.filter((f) => DASHBOARD_FORM_IDS.indexOf(f.id) !== -1);
    const recordCount = appState.dbConnected
      ? appState.dbRecords.length
      : appState.localDrafts.filter((d) => KEPT_FORM_IDS.indexOf(d.formId) !== -1).length;
    const storageLabel = appState.dbConnected ? 'MySQL' : 'Local';
    const storageSub = appState.dbConnected ? 'coa_gam_system' : 'Browser storage';

    const cards = visibleForms
      .map((form) => {
        const visual = getFormVisual(form.id);
        const safeTitle = esc(form.title);
        const safeAppendix = esc(form.appendix.replace('Appendix ', 'App. '));
        const safeCategory = esc(form.category);
        const safeDesc = esc(visual.desc || 'Open this form to create, edit, and print its PDF.');
        const paper = form.defaultPaper || 'A4';
        const orientation = form.defaultOrientation === 'landscape' ? 'Landscape' : 'Portrait';
        return (
          '<article class="dash-card dash-accent-' + visual.accent + '">' +
          '<div class="dash-card-top">' +
          '<span class="dash-appendix">' + safeAppendix + '</span>' +
          '<span class="dash-category">' + safeCategory + '</span>' +
          '</div>' +
          '<span class="dash-card-icon">' + visual.icon + '</span>' +
          '<h3 class="dash-title">' + safeTitle + '</h3>' +
          '<p class="dash-desc">' + safeDesc + '</p>' +
          '<div class="dash-meta">' +
          '<span class="dash-meta-item">' + esc(paper) + '</span>' +
          '<span class="dash-meta-item">' + esc(orientation) + '</span>' +
          '<span class="dash-meta-item">PDF ready</span>' +
          '</div>' +
          '<button type="button" class="btn btn-primary dash-open" data-form-id="' + esc(form.id) + '">' +
          'Open Form<span class="dash-open-arrow" aria-hidden="true">&#8594;</span>' +
          '</button>' +
          '</article>'
        );
      })
      .join('');

    const now = new Date();
    const hour = now.getHours();
    const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
    const today = now.toLocaleDateString('en-US', {
      weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
    });

    const localVisible = appState.localDrafts
      .map((d, idx) => ({ d, idx }))
      .filter(({ d }) => KEPT_FORM_IDS.indexOf(d.formId) !== -1);
    const recent = appState.dbConnected
      ? appState.dbRecords.slice(0, 4)
      : localVisible.slice(0, 4);
    const recentTotal = appState.dbConnected ? appState.dbRecords.length : localVisible.length;
    const recentHtml = recent.length
      ? '<section class="dash-recent">' +
        '<div class="dash-section-head">' +
        '<h3>Recent Records</h3>' +
        '<span>' + recent.length + ' of ' + recentTotal + ' &bull; click to open</span>' +
        '</div>' +
        '<div class="dash-recent-list">' +
        recent
          .map((item) => {
            if (appState.dbConnected) {
              const rec = item;
              const visual = getFormVisual(rec.form_id);
              const appendix = String(rec.appendix || '').replace('Appendix ', 'App. ');
              const meta = [appendix, '#' + rec.id, rec.reference_no].filter(Boolean).join(' • ');
              return (
                '<button type="button" class="dash-recent-item dash-accent-' + visual.accent + '" data-open-record="' + esc(String(rec.id)) + '">' +
                '<span class="dash-recent-icon">' + visual.icon + '</span>' +
                '<span class="dash-recent-main">' +
                '<span class="dash-recent-title">' + esc(rec.record_label || 'Untitled record') + '</span>' +
                '<span class="dash-recent-sub">' + esc(meta) + '</span>' +
                '</span>' +
                '<span class="dash-recent-arrow" aria-hidden="true">&#8594;</span>' +
                '</button>'
              );
            }
            const d = item.d;
            const def = getFormDef(d.formId);
            const visual = getFormVisual(d.formId);
            const appendix = def ? def.appendix.replace('Appendix ', 'App. ') : d.formId;
            const amtRaw = (d.data && (d.data.amountDue || d.data.totalAmount)) || '';
            const meta = [appendix, amtRaw ? '₱' + amtRaw : '', d.savedAt].filter(Boolean).join(' • ');
            return (
              '<button type="button" class="dash-recent-item dash-accent-' + visual.accent + '" data-open-local-record="' + item.idx + '">' +
              '<span class="dash-recent-icon">' + visual.icon + '</span>' +
              '<span class="dash-recent-main">' +
              '<span class="dash-recent-title">' + esc(d.name || 'Untitled draft') + '</span>' +
              '<span class="dash-recent-sub">' + esc(meta) + '</span>' +
              '</span>' +
              '<span class="dash-recent-arrow" aria-hidden="true">&#8594;</span>' +
              '</button>'
            );
          })
          .join('') +
        '</div>' +
        '</section>'
      : '';

    return (
      '<div class="dash-wrap">' +
      '<section class="dash-hero">' +
      '<div class="dash-aurora" aria-hidden="true"><span></span><span></span><span></span></div>' +
      '<div class="dash-hero-top">' +
      '<div class="dash-eyebrow"><span class="dash-eyebrow-dot"></span>COA GAM Forms Suite</div>' +
      '<div class="dash-date"><span class="dash-live-dot"></span>' + esc(today) + '</div>' +
      '</div>' +
      '<h2 class="dash-main-title">Document Dashboard</h2>' +
      '<p class="dash-subtitle">' + esc(greeting) + ' — everything you need to prepare, review, and print official COA forms.</p>' +
      '<div class="dash-stats">' +
      dashStat('Active forms', visibleForms.length, 'blue', 'Focused set', STAT_ICONS.forms) +
      dashStat('Saved records', recordCount, 'emerald', appState.dbConnected ? 'In database' : 'In browser', STAT_ICONS.records) +
      dashStat('Storage', storageLabel, 'violet', storageSub, STAT_ICONS.storage) +
      dashStat('PDF mode', 'Locked', 'amber', 'Print-ready', STAT_ICONS.pdf) +
      '</div>' +
      '</section>' +
      '<div class="dash-section-head">' +
      '<h3>Available Forms</h3>' +
      '<span>' + visibleForms.length + ' official documents</span>' +
      '</div>' +
      '<div class="dash-grid">' + cards + '</div>' +
      recentHtml +
      '<div class="dash-footer">Print / Save PDF produces a locked, non-editable document.</div>' +
      '</div>'
    );
  }

  function renderActiveForm() {
    const def = getActiveFormDef();
    if (def.id === 'dashboard') {
      renderDashboard();
      return;
    }
    const state = getActiveState();
    els.paperSheet.classList.remove('dashboard-mode');
    let status = null;
    if (appState.autoCalc && typeof def.recalculate === 'function') {
      status = def.recalculate(state);
    }

    els.toolbarAppendix.textContent = def.appendix;
    els.toolbarTitle.textContent = def.title;
    updatePageSetup();
    updateSaveButtonLabel();
    renderNav();

    els.paperSheet.classList.toggle('appendix61-sheet', def.id === 'appendix61');
    els.formContainer.innerHTML = buildFormLetterhead() + def.render(state, appState.autoCalc);
    updateStatusBar(status);
    resizeAllTextareas();
    applyPdfLockState();
  }

  function buildFormLetterhead() {
    return (
      '<div class="form-letterhead">' +
      '<img class="form-letterhead-logo" src="logo.jpg" alt="Agusan del Sur State University logo" />' +
      '<div class="form-letterhead-text">' +
      '<div class="form-letterhead-republic">Republic of the Philippines</div>' +
      '<div class="form-letterhead-name">Agusan del Sur State University</div>' +
      '</div>' +
      '</div>'
    );
  }

  function syncComputedDom(state) {
    const inputs = els.formContainer.querySelectorAll('[data-path]');
    inputs.forEach((el) => {
      if (el === document.activeElement) return;
      const path = el.getAttribute('data-path');
      const val = getByPath(state, path);
      if (el.type === 'checkbox') {
        el.checked = Boolean(val);
      } else {
        const strVal = val === null || val === undefined ? '' : String(val);
        if (el.value !== strVal) {
          el.value = strVal;
          if (el.tagName === 'TEXTAREA') autoResizeTextarea(el);
        }
      }
    });
  }

  function handleFormInput(e) {
    if (isCurrentFormLocked()) return;
    const target = e.target;
    if (!target || !target.hasAttribute('data-path')) return;

    const path = target.getAttribute('data-path');
    const def = getActiveFormDef();
    const state = getActiveState();

    let value = target.type === 'checkbox' ? target.checked : target.value;

    // Auto-insert thousand separators in numeric fields (e.g. 41200 -> 41,200).
    // On blur, money fields are normalized to 2 decimals (e.g. 41,200.00).
    const isNumericField =
      typeof value === 'string' &&
      !target.readOnly &&
      target.classList.contains('f-input') &&
      target.classList.contains('right');
    const isQty = /(^|\.)(quantity|qty|recQty|issQty|balQty)$/i.test(path || '');

    if (isNumericField) {
      const formatted = formatNumberInputWithCaret(value, target.selectionStart);
      value = formatted.value;
      if (e.type === 'change' && !isQty) {
        value = formatMoneyInput(value);
      }
      if (target.value !== value) {
        target.value = value;
        if (e.type !== 'change') {
          try {
            target.setSelectionRange(formatted.caret, formatted.caret);
          } catch (_) {}
        }
      }
    }

    setByPath(state, path, value);

    if (def.id === 'appendix61' && path === 'totalAmountWords') {
      state.wordsManual = Boolean(String(value).trim());
    }

    if (target.tagName === 'TEXTAREA') {
      autoResizeTextarea(target);
    }

    if (appState.autoCalc && typeof def.recalculate === 'function') {
      const status = def.recalculate(state);
      syncComputedDom(state);
      updateStatusBar(status);
    }

    persistStates({ debounce: true });
  }

  function addRowsToTable(tableKey, count) {
    if (isCurrentFormLocked()) return;
    const def = getActiveFormDef();
    const state = getActiveState();
    const factory = tableKey === 'accountingRows' ? def.accountingRowFactory : def.rowFactory;
    if (!factory || !Array.isArray(state[tableKey])) return;

    for (let i = 0; i < count; i++) {
      state[tableKey].push(factory());
    }
    persistStates();
    renderActiveForm();
  }

  function removeRowFromTable(tableKey, idx) {
    if (isCurrentFormLocked()) return;
    const state = getActiveState();
    if (!Array.isArray(state[tableKey]) || state[tableKey].length <= 1) {
      showToast('At least 1 row must remain in the table.', 'warn');
      return;
    }
    state[tableKey].splice(idx, 1);
    persistStates();
    renderActiveForm();
  }

  function suggestRecordLabel(def, state) {
    const ref =
      state.reportNo ||
      state.poNo ||
      state.prNo ||
      state.dvNo ||
      state.jevNo ||
      state.serialNo ||
      state.uacsCode ||
      state.glCode ||
      state.itemCode ||
      state.stockNo ||
      '';
    const party =
      state.supplier ||
      state.payee ||
      state.claimantName ||
      state.accountTitle ||
      state.accountOf ||
      state.item ||
      '';
    const parts = [def.appendix];
    if (ref) parts.push(ref);
    if (party) parts.push(party);
    if (parts.length === 1) parts.push(new Date().toLocaleDateString());
    return parts.join(' — ');
  }

  async function apiRequest(url, options) {
    const resp = await fetch(url, Object.assign({
      headers: { 'Content-Type': 'application/json' },
    }, options || {}));
    const json = await resp.json();
    if (!resp.ok || !json.ok) {
      throw new Error(json.error || 'API request failed (' + resp.status + ')');
    }
    return json;
  }

  async function detectBackend() {
    if (window.location.protocol === 'file:') {
      setDbMode(false);
      return;
    }
    try {
      const res = await apiRequest('api/health.php');
      setDbMode(true, res.records);

      if (res.records === 0 && sampleRecords.length) {
        try {
          await seedAllSampleDataToDb({ silent: true });
        } catch (_) {}
      }

      // Settings and the records list are independent; run them together
      // instead of one round trip after another.
      const results = await Promise.allSettled([
        loadDbSettings(),
        fetchDbRecords(),
      ]);
      const settingsChanged = results[0].status === 'fulfilled' && results[0].value === true;

      if (settingsChanged) {
        const state = getActiveState();
        if (!String(state.entityName || '').trim()) {
          state.entityName = appState.defaults.entityName || '';
          renderActiveForm();
        }
      }

      // Refresh dashboard stats once the database mode/records are known.
      if (appState.activeFormId === 'dashboard') {
        renderDashboard();
      }
    } catch (_) {
      setDbMode(false);
    }
  }

  function setDbMode(connected, count) {
    appState.dbConnected = connected;
    if (connected) {
      els.dbStatusBadge.textContent = 'MySQL: coa_gam_system';
      els.dbStatusBadge.className = 'db-badge db-mysql';
      els.dbStatusBadge.title = 'Connected to PHP + MySQL (coa_gam_system)';
      els.seedDbBtn.hidden = false;
      els.seedDbBtn.textContent = 'Seed Sample DB';
      els.seedDbBtn.title = 'Insert June 2026 sample records into MySQL';
      els.recordsModalSub.textContent = 'Connected to MySQL (coa_gam_system) — Save, update, load, search & delete';
      if (typeof count === 'number') {
        els.recordsCount.textContent = String(count);
      }
      syncSideRecordsCount();
    } else {
      els.dbStatusBadge.textContent = 'Local Mode';
      els.dbStatusBadge.className = 'db-badge db-local';
      els.dbStatusBadge.title = 'Offline browser storage (run on localhost PHP + MySQL for DB sync)';
      els.seedDbBtn.hidden = false;
      els.seedDbBtn.textContent = 'Seed Sample Records';
      els.seedDbBtn.title = 'Restore all June 2026 sample records into browser storage';
      els.recordsModalSub.textContent = 'Offline Local Mode — Saved in browser storage';
      updateRecordsBadge();
    }
    updateSaveButtonLabel();
  }

  async function loadDbSettings() {
    try {
      const res = await apiRequest('api/settings.php');
      if (!res.settings) return false;

      let changed = false;
      if (res.settings.entityName && res.settings.entityName !== appState.defaults.entityName) {
        appState.defaults.entityName = res.settings.entityName;
        changed = true;
      }
      if (res.settings.fundCluster && res.settings.fundCluster !== appState.defaults.fundCluster) {
        appState.defaults.fundCluster = res.settings.fundCluster;
        changed = true;
      }

      els.globalEntityName.value = appState.defaults.entityName || '';
      els.globalFundCluster.value = appState.defaults.fundCluster || '';
      if (changed) persistDefaults();
      return changed;
    } catch (_) {
      return false;
    }
  }

  async function fetchDbRecords() {
    if (!appState.dbConnected) return;
    const q = encodeURIComponent(els.recordsSearchInput.value.trim());
    const f = encodeURIComponent(els.recordsFilterSelect.value);
    const res = await apiRequest('api/forms.php?q=' + q + '&form_id=' + f);
    appState.dbRecords = (res.records || []).filter(
      (rec) => KEPT_FORM_IDS.indexOf(rec.form_id) !== -1
    );
    if (!q && !f) {
      els.recordsCount.textContent = String(appState.dbRecords.length);
      syncSideRecordsCount();
    }
  }

  function syncSideRecordsCount() {
    if (els.sideRecordsCount) {
      els.sideRecordsCount.textContent = els.recordsCount.textContent;
    }
  }

  async function loadDbRecord(id) {
    const res = await apiRequest('api/forms.php?id=' + id);
    const rec = res.record;
    const def = getFormDef(rec.form_id);
    if (!def) {
      showToast('This record belongs to a removed form.', 'error');
      return;
    }
    appState.statesByForm[def.id] = Object.assign(
      def.createInitialState(appState.defaults),
      rec.data || {}
    );
    appState.loadedRecordByForm[def.id] = { id: rec.id, label: rec.record_label };
    appState.lockedByForm[def.id] = false;
    appState.activeFormId = def.id;
    persistStates();
    renderActiveForm();
    els.recordsModal.hidden = true;
    showToast('Loaded record #' + rec.id + '.', 'ok');
  }

  function updateRecordsBadge() {
    if (appState.dbConnected) {
      els.recordsCount.textContent = String(appState.dbRecords.length);
    } else {
      els.recordsCount.textContent = String(
        appState.localDrafts.filter((d) => KEPT_FORM_IDS.indexOf(d.formId) !== -1).length
      );
    }
    syncSideRecordsCount();
  }

  async function saveNewToDbOrLocal(label) {
    const def = getActiveFormDef();
    const state = getActiveState();
    if (appState.autoCalc && typeof def.recalculate === 'function') {
      def.recalculate(state);
    }

    if (appState.dbConnected) {
      const res = await apiRequest('api/forms.php', {
        method: 'POST',
        body: JSON.stringify({
          form_id: def.id,
          appendix: def.appendix,
          form_title: def.title,
          record_label: label,
          data: state,
        }),
      });
      appState.loadedRecordByForm[def.id] = { id: res.id, label };
      await fetchDbRecords();
      updateSaveButtonLabel();
      flashSaved('Saved #' + res.id);
      showToast('Saved record #' + res.id + ' to MySQL.', 'ok');
    } else {
      appState.localDrafts.unshift({
        name: label,
        formId: def.id,
        savedAt: new Date().toLocaleString(),
        data: clone(state),
      });
      persistLocalDrafts();
      flashSaved('Draft Saved');
      showToast('Saved local draft.', 'ok');
    }
  }

  async function updateLoadedInDb(label) {
    const def = getActiveFormDef();
    const loaded = appState.loadedRecordByForm[def.id];
    if (!appState.dbConnected || !loaded || !loaded.id) return;
    const state = getActiveState();
    if (appState.autoCalc && typeof def.recalculate === 'function') {
      def.recalculate(state);
    }

    await apiRequest('api/forms.php?id=' + loaded.id, {
      method: 'PUT',
      body: JSON.stringify({
        form_id: def.id,
        appendix: def.appendix,
        form_title: def.title,
        record_label: label || loaded.label,
        data: state,
      }),
    });
    loaded.label = label || loaded.label;
    await fetchDbRecords();
    updateSaveButtonLabel();
    flashSaved('Updated #' + loaded.id);
    showToast('Updated record #' + loaded.id + ' in MySQL.', 'ok');
  }

  async function seedAllSampleDataToDb(options) {
    if (!appState.dbConnected) return;
    const silent = Boolean(options && options.silent);
    const sourceList = sampleRecords.length
      ? sampleRecords
      : formsList
          .filter((def) => Boolean(sampleMap[def.id]))
          .map((def) => ({
            formId: def.id,
            label: null,
            data: sampleMap[def.id],
          }));

    const records = [];
    sourceList.forEach((item) => {
      const def = getFormDef(item.formId);
      if (!def) return;
      const state = mergeSampleIntoState(def, item.data);
      const ref =
        state.reportNo || state.poNo || state.prNo || state.dvNo || state.jevNo ||
        state.serialNo || state.uacsCode || state.glCode || state.itemCode || state.stockNo || '';
      const party =
        state.supplier || state.payee || state.claimantName || state.accountTitle ||
        state.accountOf || state.item || 'Various Payees';
      const amt =
        state.grandTotal || state.totalAmount || state.amountDue || state.totalSpent ||
        state.totalDebit || state.endingBalance || '0';
      records.push({
        form_id: def.id,
        appendix: def.appendix,
        form_title: def.title,
        record_label: item.label || suggestRecordLabel(def, state),
        reference_no: ref,
        entity_name: state.entityName || '',
        fund_cluster: state.fundCluster || '',
        payee_or_party: party,
        record_date: state.date || state.periodCovered || '',
        total_amount: amt,
        data: state,
      });
    });

    const res = await apiRequest('api/seed.php', {
      method: 'POST',
      body: JSON.stringify({ records }),
    });
    await fetchDbRecords();
    renderRecordsList();
    if (appState.activeFormId === 'dashboard') {
      renderDashboard();
    }
    if (!silent) {
      showToast('Seeded ' + res.inserted + ' new record(s) (Total: ' + res.total_records + ').', 'ok');
    }
  }

  function renderRecordsList() {
    if (appState.dbConnected) {
      const list = appState.dbRecords;
      if (!list.length) {
        els.recordsList.innerHTML =
          '<div class="empty-state">No matching records in MySQL. Click <strong>Save as New</strong> or <strong>Seed Sample DB</strong> to populate sample records.</div>';
        return;
      }
      els.recordsList.innerHTML = list
        .map((rec) => {
          const amtNum = Number(rec.total_amount || 0);
          const amtText = amtNum > 0 ? ' &bull; ₱' + amtNum.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '';
          return (
            '<div class="draft-item">' +
            '<div>' +
            '<div class="draft-meta-title">#' + rec.id + ' &mdash; ' + esc(rec.record_label) + '</div>' +
            '<div class="draft-meta-sub">' +
            esc(rec.appendix + ' (' + rec.form_title + ')') +
            (rec.reference_no ? ' &bull; Ref: ' + esc(rec.reference_no) : '') +
            amtText +
            ' &bull; ' + esc(rec.updated_at || '') +
            '</div>' +
            '</div>' +
            '<div class="draft-actions">' +
            '<button type="button" class="btn btn-secondary btn-sm" data-load-db="' + rec.id + '">Load</button>' +
            '<button type="button" class="btn btn-danger-outline btn-sm" data-del-db="' + rec.id + '">Delete</button>' +
            '</div>' +
            '</div>'
          );
        })
        .join('');
      return;
    }

    const q = els.recordsSearchInput.value.trim().toLowerCase();
    const f = els.recordsFilterSelect.value;
    const filtered = appState.localDrafts
      .map((d, idx) => ({ d, idx }))
      .filter(({ d }) => {
        if (KEPT_FORM_IDS.indexOf(d.formId) === -1) return false;
        if (f && d.formId !== f) return false;
        if (!q) return true;
        return (
          (d.name || '').toLowerCase().includes(q) ||
          JSON.stringify(d.data || {}).toLowerCase().includes(q)
        );
      });

    if (filtered.length === 0) {
      els.recordsList.innerHTML =
        '<div class="empty-state">No saved local drafts match your search.</div>';
      return;
    }

    els.recordsList.innerHTML = filtered
      .map(({ d, idx }) => {
        const def = getFormDef(d.formId);
        const label = def ? def.appendix + ' — ' + def.title : d.formId;
        const amtRaw = (d.data && (d.data.amountDue || d.data.totalAmount)) || '';
        const amtText = amtRaw ? ' &bull; ₱' + esc(String(amtRaw)) : '';
        return (
          '<div class="draft-item">' +
          '<div>' +
          '<div class="draft-meta-title">' + esc(d.name) + '</div>' +
          '<div class="draft-meta-sub">' + esc(label) + amtText + ' &bull; ' + esc(d.savedAt) + '</div>' +
          '</div>' +
          '<div class="draft-actions">' +
          '<button type="button" class="btn btn-secondary btn-sm" data-load-local="' + idx + '">Load</button>' +
          '<button type="button" class="btn btn-danger-outline btn-sm" data-del-local="' + idx + '">Delete</button>' +
          '</div>' +
          '</div>'
        );
      })
      .join('');
  }

  function openRecordsModal(focusLabel) {
    const def = getActiveFormDef();
    const state = getActiveState();
    const loaded = appState.loadedRecordByForm[def.id];

    els.recordLabelInput.value = loaded && loaded.label ? loaded.label : suggestRecordLabel(def, state);
    els.updateRecordBtn.hidden = !(appState.dbConnected && loaded && loaded.id);
    if (!els.updateRecordBtn.hidden) {
      els.updateRecordBtn.textContent = 'Update #' + loaded.id;
    }

    els.recordsModal.hidden = false;
    if (focusLabel) {
      setTimeout(() => {
        els.recordLabelInput.focus();
        els.recordLabelInput.select();
      }, 30);
    }

    if (appState.dbConnected) {
      fetchDbRecords().then(renderRecordsList).catch((err) => showToast(err.message, 'error'));
    } else {
      renderRecordsList();
    }
  }

  function bindEvents() {
    els.formNav.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-form-id]');
      if (!btn) return;
      appState.activeFormId = btn.getAttribute('data-form-id');
      persistStates();
      renderActiveForm();
      els.sidebar.classList.remove('open');
    });

    els.openSidebarBtn.addEventListener('click', () => els.sidebar.classList.add('open'));
    els.closeSidebarBtn.addEventListener('click', () => els.sidebar.classList.remove('open'));

    els.formContainer.addEventListener('input', handleFormInput);
    els.formContainer.addEventListener('change', handleFormInput);

    els.formContainer.addEventListener('click', (e) => {
      if (isCurrentFormLocked()) return;
      const delBtn = e.target.closest('[data-del-table]');
      if (delBtn) {
        const tableKey = delBtn.getAttribute('data-del-table');
        const idx = Number(delBtn.getAttribute('data-del-idx'));
        removeRowFromTable(tableKey, idx);
        return;
      }

      const addBtn = e.target.closest('[data-add-table]');
      if (addBtn) {
        addRowsToTable(addBtn.getAttribute('data-add-table'), 1);
      }
    });

    els.formContainer.addEventListener('click', (e) => {
      const openBtn = e.target.closest('[data-form-id]');
      if (openBtn) {
        appState.activeFormId = openBtn.getAttribute('data-form-id');
        persistStates();
        renderActiveForm();
        els.sidebar.classList.remove('open');
        return;
      }

      const openRecordsBtn = e.target.closest('[data-open-records]');
      if (openRecordsBtn) {
        openRecordsModal(false);
        return;
      }

      const recordBtn = e.target.closest('[data-open-record]');
      if (recordBtn) {
        const id = Number(recordBtn.getAttribute('data-open-record'));
        recordBtn.classList.add('is-loading');
        loadDbRecord(id)
          .catch((err) => showToast('Load failed: ' + err.message, 'error'))
          .finally(() => recordBtn.classList.remove('is-loading'));
        return;
      }

      const localBtn = e.target.closest('[data-open-local-record]');
      if (localBtn) {
        const idx = Number(localBtn.getAttribute('data-open-local-record'));
        const draft = appState.localDrafts[idx];
        if (!draft || !getFormDef(draft.formId)) return;
        const def = getFormDef(draft.formId);
        appState.statesByForm[def.id] = Object.assign(
          def.createInitialState(appState.defaults),
          clone(draft.data)
        );
        appState.lockedByForm[def.id] = false;
        appState.activeFormId = def.id;
        persistStates();
        renderActiveForm();
        showToast('Loaded ' + draft.name + '.', 'ok');
      }
    });

    els.paperSizeSelect.addEventListener('change', () => {
      const def = getActiveFormDef();
      appState.pagePrefsByForm[def.id] = {
        paper: els.paperSizeSelect.value,
        orientation: els.orientationSelect.value,
      };
      updatePageSetup();
    });

    els.orientationSelect.addEventListener('change', () => {
      const def = getActiveFormDef();
      appState.pagePrefsByForm[def.id] = {
        paper: els.paperSizeSelect.value,
        orientation: els.orientationSelect.value,
      };
      updatePageSetup();
    });

    els.autoCalcToggle.addEventListener('change', () => {
      appState.autoCalc = els.autoCalcToggle.checked;
      renderActiveForm();
    });

    els.loadSampleBtn.addEventListener('click', () => {
      if (isCurrentFormLocked()) return;
      const def = getActiveFormDef();
      const sample = sampleMap[def.id];
      if (!sample) {
        showToast('No sample preset found for ' + def.appendix, 'warn');
        return;
      }
      appState.statesByForm[def.id] = mergeSampleIntoState(def, sample);
      delete appState.loadedRecordByForm[def.id];
      persistStates();
      renderActiveForm();
      flashSaved('Sample Loaded');
      showToast('Loaded sample data for ' + def.appendix + '.', 'ok');
    });

    els.saveRecordBtn.addEventListener('click', async () => {
      const def = getActiveFormDef();
      const loaded = appState.loadedRecordByForm[def.id];
      try {
        if (appState.dbConnected && loaded && loaded.id) {
          await updateLoadedInDb(loaded.label);
        } else {
          openRecordsModal(true);
        }
      } catch (err) {
        showToast('Save error: ' + err.message, 'error');
      }
    });

    els.applyDefaultsBtn.addEventListener('click', async () => {
      if (isCurrentFormLocked()) return;
      appState.defaults.entityName = els.globalEntityName.value.trim();
      appState.defaults.fundCluster = els.globalFundCluster.value.trim();
      persistDefaults();

      if (appState.dbConnected) {
        try {
          await apiRequest('api/settings.php', {
            method: 'POST',
            body: JSON.stringify(appState.defaults),
          });
        } catch (_) {}
      }

      const state = getActiveState();
      if ('entityName' in state && appState.defaults.entityName) {
        state.entityName = appState.defaults.entityName;
      }
      if ('fundCluster' in state && appState.defaults.fundCluster) {
        state.fundCluster = appState.defaults.fundCluster;
      }
      persistStates();
      renderActiveForm();
      showToast('Applied global defaults.', 'ok');
    });

    els.clearFormBtn.addEventListener('click', () => {
      if (isCurrentFormLocked()) return;
      const def = getActiveFormDef();
      if (!confirm('Clear all fields in ' + def.appendix + ' (' + def.title + ')?')) return;
      appState.statesByForm[def.id] = def.createInitialState(appState.defaults);
      delete appState.loadedRecordByForm[def.id];
      persistStates();
      renderActiveForm();
      showToast('Cleared ' + def.appendix + '.', 'ok');
    });

    els.unlockEditBtn.addEventListener('click', () => {
      if (isCurrentFormLocked()) {
        appState.lockedByForm[appState.activeFormId] = false;
        persistStates();
        renderActiveForm();
        showToast('Form unlocked for editing.', 'ok');
      } else {
        appState.lockedByForm[appState.activeFormId] = true;
        persistStates();
        resizeAllTextareas();
        applyPdfLockState();
        showToast('Form locked for PDF / read-only editing.', 'warn');
      }
    });

    const originalTitle = document.title;
    window.addEventListener('beforeprint', () => {
      // Blank title prevents the browser from printing date/title in the PDF header.
      document.title = ' ';
    });
    window.addEventListener('afterprint', () => {
      document.title = originalTitle;
    });

    els.printPdfBtn.addEventListener('click', () => {
      appState.lockedByForm[appState.activeFormId] = true;
      persistStates();
      resizeAllTextareas();
      applyPdfLockState();
      showToast('Form locked as Read-Only for PDF.', 'warn');
      requestAnimationFrame(() => {
        window.print();
      });
    });

    // ---------- Sidebar Quick Actions ----------
    function requireOpenForm() {
      if (appState.activeFormId === 'dashboard') {
        showToast('Open a form first, then use this action.', 'warn');
        return false;
      }
      return true;
    }

    function closeSidebarOnMobile() {
      els.sidebar.classList.remove('open');
    }

    if (els.sideRecordsBtn) {
      els.sideRecordsBtn.addEventListener('click', () => {
        openRecordsModal(false);
        closeSidebarOnMobile();
      });
    }

    if (els.sideLoadSampleBtn) {
      els.sideLoadSampleBtn.addEventListener('click', () => {
        if (!requireOpenForm()) return;
        closeSidebarOnMobile();
        els.loadSampleBtn.click();
      });
    }

    if (els.sideSaveRecordBtn) {
      els.sideSaveRecordBtn.addEventListener('click', () => {
        if (!requireOpenForm()) return;
        closeSidebarOnMobile();
        els.saveRecordBtn.click();
      });
    }

    if (els.sidePrintBtn) {
      els.sidePrintBtn.addEventListener('click', () => {
        if (!requireOpenForm()) return;
        closeSidebarOnMobile();
        els.printPdfBtn.click();
      });
    }

    els.exportJsonBtn.addEventListener('click', () => {
      const def = getActiveFormDef();
      const payload = {
        formId: def.id,
        appendix: def.appendix,
        title: def.title,
        exportedAt: new Date().toISOString(),
        data: getActiveState(),
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = def.id + '-' + new Date().toISOString().slice(0, 10) + '.json';
      a.click();
      URL.revokeObjectURL(url);
    });

    els.importJsonBtn.addEventListener('click', () => {
      if (isCurrentFormLocked()) return;
      els.importFileInput.value = '';
      els.importFileInput.click();
    });

    els.importFileInput.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result));
          const targetId = parsed.formId && getFormDef(parsed.formId) ? parsed.formId : appState.activeFormId;
          const def = getFormDef(targetId);
          const fresh = def.createInitialState(appState.defaults);
          appState.statesByForm[targetId] = Object.assign(fresh, parsed.data || {});
          appState.lockedByForm[targetId] = false;
          delete appState.loadedRecordByForm[targetId];
          appState.activeFormId = targetId;
          persistStates();
          renderActiveForm();
          showToast('Imported JSON into ' + def.appendix + '.', 'ok');
        } catch (err) {
          showToast('Invalid JSON form file: ' + err.message, 'error');
        }
      };
      reader.readAsText(file);
    });

    els.recordsBtn.addEventListener('click', () => openRecordsModal(false));
    els.closeRecordsModalBtn.addEventListener('click', () => {
      els.recordsModal.hidden = true;
    });
    els.recordsModal.addEventListener('click', (e) => {
      if (e.target === els.recordsModal) els.recordsModal.hidden = true;
    });

    let searchTimer = null;
    els.recordsSearchInput.addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        if (appState.dbConnected) {
          fetchDbRecords().then(renderRecordsList).catch(() => {});
        } else {
          renderRecordsList();
        }
      }, 220);
    });

    els.recordsFilterSelect.addEventListener('change', () => {
      if (appState.dbConnected) {
        fetchDbRecords().then(renderRecordsList).catch(() => {});
      } else {
        renderRecordsList();
      }
    });

    els.saveNewRecordBtn.addEventListener('click', async () => {
      const label = els.recordLabelInput.value.trim();
      if (!label) {
        showToast('Please enter a record label.', 'warn');
        els.recordLabelInput.focus();
        return;
      }
      try {
        await saveNewToDbOrLocal(label);
        renderRecordsList();
        els.updateRecordBtn.hidden = !appState.dbConnected;
        const loaded = appState.loadedRecordByForm[appState.activeFormId];
        if (loaded && loaded.id) {
          els.updateRecordBtn.textContent = 'Update #' + loaded.id;
        }
      } catch (err) {
        showToast('Save failed: ' + err.message, 'error');
      }
    });

    els.updateRecordBtn.addEventListener('click', async () => {
      const label = els.recordLabelInput.value.trim();
      try {
        await updateLoadedInDb(label);
        renderRecordsList();
      } catch (err) {
        showToast('Update failed: ' + err.message, 'error');
      }
    });

    els.seedDbBtn.addEventListener('click', async () => {
      try {
        if (appState.dbConnected) {
          await seedAllSampleDataToDb();
        } else {
          seedLocalSampleRecords();
          renderRecordsList();
          if (appState.activeFormId === 'dashboard') {
            renderDashboard();
          }
        }
      } catch (err) {
        showToast('Seed failed: ' + err.message, 'error');
      }
    });

    els.recordsList.addEventListener('click', async (e) => {
      const loadDbBtn = e.target.closest('[data-load-db]');
      if (loadDbBtn) {
        const id = Number(loadDbBtn.getAttribute('data-load-db'));
        try {
          await loadDbRecord(id);
        } catch (err) {
          showToast('Load failed: ' + err.message, 'error');
        }
        return;
      }

      const delDbBtn = e.target.closest('[data-del-db]');
      if (delDbBtn) {
        const id = Number(delDbBtn.getAttribute('data-del-db'));
        if (!confirm('Delete MySQL record #' + id + '?')) return;
        try {
          await apiRequest('api/forms.php?id=' + id, { method: 'DELETE' });
          Object.keys(appState.loadedRecordByForm).forEach((fid) => {
            if (appState.loadedRecordByForm[fid].id === id) {
              delete appState.loadedRecordByForm[fid];
            }
          });
          await fetchDbRecords();
          updateSaveButtonLabel();
          renderRecordsList();
          showToast('Deleted record #' + id + '.', 'ok');
        } catch (err) {
          showToast('Delete failed: ' + err.message, 'error');
        }
        return;
      }

      const loadLocalBtn = e.target.closest('[data-load-local]');
      if (loadLocalBtn) {
        const idx = Number(loadLocalBtn.getAttribute('data-load-local'));
        const draft = appState.localDrafts[idx];
        if (!draft || !getFormDef(draft.formId)) return;
        const def = getFormDef(draft.formId);
        appState.statesByForm[def.id] = Object.assign(
          def.createInitialState(appState.defaults),
          clone(draft.data)
        );
        appState.lockedByForm[def.id] = false;
        appState.activeFormId = def.id;
        persistStates();
        renderActiveForm();
        els.recordsModal.hidden = true;
        showToast('Loaded local draft.', 'ok');
        return;
      }

      const delLocalBtn = e.target.closest('[data-del-local]');
      if (delLocalBtn) {
        const idx = Number(delLocalBtn.getAttribute('data-del-local'));
        appState.localDrafts.splice(idx, 1);
        persistLocalDrafts();
        renderRecordsList();
        showToast('Deleted local draft.', 'ok');
      }
    });
  }

  function init() {
    populateFilterDropdown();
    loadStorage();
    updateRecordsBadge();
    bindEvents();
    renderActiveForm();
    detectBackend();
  }

  init();
})(window);
