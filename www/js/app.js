(function () {
  'use strict';

  // ---------- 版本信息（每次发版手动更新） ----------
  var APP_VERSION = '1.2.0';
  var REPO_OWNER = 'TeYoMe';
  var REPO_NAME = 'ledger-app';
  // 版本检查走 GitHub API（有 CORS）；下载同时提供 Gitee / GitHub 两个源
  var GITEE_OWNER = 'luxianhu_admin';
  var GITEE_REPO = 'ledger-app';

  // ---------- 默认分类 ----------
  // 图标用 "ti:图标名" 表示 Tabler 矢量图标；纯 emoji 表示旧格式，两者都兼容
  var DEFAULT_CATEGORIES = {
    expense: [
      { name: '餐饮', icon: 'ti:tools-kitchen' }, { name: '交通', icon: 'ti:car' },
      { name: '购物', icon: 'ti:shopping-bag' }, { name: '居住', icon: 'ti:home' },
      { name: '娱乐', icon: 'ti:device-gamepad' }, { name: '医疗', icon: 'ti:pill' },
      { name: '教育', icon: 'ti:book' }, { name: '人情', icon: 'ti:gift' },
      { name: '通讯', icon: 'ti:device-mobile' }, { name: '其他', icon: 'ti:dots' }
    ],
    income: [
      { name: '工资', icon: 'ti:wallet' }, { name: '奖金', icon: 'ti:trophy' },
      { name: '兼职', icon: 'ti:briefcase' }, { name: '理财', icon: 'ti:trending-up' },
      { name: '红包', icon: 'ti:gift' }, { name: '报销', icon: 'ti:receipt' },
      { name: '其他', icon: 'ti:dots' }
    ]
  };
  var ICON_PREFIX = 'ti:';

  // 把图标值渲染成 HTML：ti:xxx -> 矢量图标；其余按 emoji 文本处理
  function renderIcon(iconStr) {
    if (!iconStr) return '📌';
    if (iconStr.indexOf(ICON_PREFIX) === 0) {
      var name = iconStr.slice(ICON_PREFIX.length).replace(/[^a-z0-9-]/g, '');
      return '<i class="ti ti-' + name + '"></i>';
    }
    return escapeHtml(iconStr);
  }

  var STORAGE_KEY = 'ledger_records_v1';
  var CAT_KEY = 'ledger_categories_v1';

  // ---------- 状态 ----------
  var state = {
    records: [], categories: null,
    type: 'expense', category: '餐饮', modalType: 'expense',
    viewYear: 0, viewMonth: 0, latestRelease: null,
    newCatIcon: 'ti:dots', pickTarget: null, iconPickerCurrent: 'ti:dots', iconPickerFilter: ''
  };

  // ---------- DOM ----------
  function $(id) { return document.getElementById(id); }
  var el = {
    amount: $('amount'), date: $('date'), note: $('note'),
    categoryGrid: $('categoryGrid'), billList: $('billList'),
    currentMonth: $('currentMonth'), monthExpense: $('monthExpense'),
    monthIncome: $('monthIncome'), monthBalance: $('monthBalance'),
    recordCount: $('recordCount'), saveBtn: $('saveBtn'), toast: $('toast'),
    categoryModal: $('categoryModal'), categoryManageList: $('categoryManageList'),
    exportModal: $('exportModal'), updateModal: $('updateModal'),
    versionLabel: $('versionLabel')
  };

  // ---------- 工具 ----------
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function money(n) { return '¥' + Number(n).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function showToast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add('show');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(function () { el.toast.classList.remove('show'); }, 2400);
  }
  function deepClone(o) { return JSON.parse(JSON.stringify(o)); }

  // ---------- 存储 ----------
  function loadRecords() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      state.records = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(state.records)) state.records = [];
    } catch (e) { state.records = []; }
  }
  function saveRecords() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state.records)); return true; }
    catch (e) { showToast('保存失败：存储空间不足'); return false; }
  }
  function loadCategories() {
    try {
      var raw = localStorage.getItem(CAT_KEY);
      if (raw) {
        var c = JSON.parse(raw);
        if (c && Array.isArray(c.expense) && Array.isArray(c.income)) { state.categories = c; return; }
      }
    } catch (e) {}
    state.categories = deepClone(DEFAULT_CATEGORIES);
    saveCategories();
  }
  function saveCategories() {
    try { localStorage.setItem(CAT_KEY, JSON.stringify(state.categories)); }
    catch (e) { showToast('分类保存失败'); }
  }
  function getIcon(type, category) {
    var list = state.categories[type] || [];
    for (var i = 0; i < list.length; i++) if (list[i].name === category) return list[i].icon;
    return '📌';
  }

  // ---------- 渲染分类（记账页） ----------
  function renderCategories() {
    var list = state.categories[state.type] || [];
    var names = list.map(function (c) { return c.name; });
    if (names.indexOf(state.category) === -1) state.category = names.length ? names[0] : '其他';
    var html = '';
    list.forEach(function (c) {
      var active = c.name === state.category ? ' active' : '';
      html += '<div class="category-item' + active + '" data-cat="' + escapeHtml(c.name) + '">' +
        '<span class="cat-icon">' + renderIcon(c.icon) + '</span>' +
        '<span class="cat-name">' + escapeHtml(c.name) + '</span></div>';
    });
    el.categoryGrid.innerHTML = html;
  }

  // ---------- 渲染汇总与列表 ----------
  function renderSummary() {
    var prefix = state.viewYear + '-' + pad(state.viewMonth + 1);
    var expense = 0, income = 0;
    state.records.forEach(function (r) {
      if (r.date && r.date.indexOf(prefix) === 0) {
        if (r.type === 'expense') expense += r.amount;
        else if (r.type === 'income') income += r.amount;
      }
    });
    el.monthExpense.textContent = money(expense);
    el.monthIncome.textContent = money(income);
    var bal = income - expense;
    el.monthBalance.textContent = (bal < 0 ? '-' : '') + money(Math.abs(bal));
    el.currentMonth.textContent = state.viewYear + '年' + (state.viewMonth + 1) + '月';
  }
  function formatDate(dateStr) {
    var parts = dateStr.split('-');
    var d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    var week = ['周日','周一','周二','周三','周四','周五','周六'][d.getDay()];
    var label = Number(parts[1]) + '月' + Number(parts[2]) + '日';
    if (dateStr === ymd(new Date())) label = '今天 · ' + label;
    return label + ' ' + week;
  }
  function renderList() {
    var prefix = state.viewYear + '-' + pad(state.viewMonth + 1);
    var monthRecords = state.records.filter(function (r) { return r.date && r.date.indexOf(prefix) === 0; });
    el.recordCount.textContent = monthRecords.length ? '共 ' + monthRecords.length + ' 笔' : '';
    if (!monthRecords.length) {
      el.billList.innerHTML = '<div class="empty-state"><div class="empty-icon">📒</div><p>这个月还没有记录，记下第一笔吧</p></div>';
      return;
    }
    var groups = {};
    monthRecords.forEach(function (r) { (groups[r.date] = groups[r.date] || []).push(r); });
    var dates = Object.keys(groups).sort().reverse();
    var html = '';
    dates.forEach(function (date) {
      var de = 0, di = 0;
      groups[date].forEach(function (r) { if (r.type === 'expense') de += r.amount; else if (r.type === 'income') di += r.amount; });
      html += '<div class="day-group"><div class="day-header"><span>' + formatDate(date) + '</span><span class="day-total">' +
        (de ? '<span class="expense">支出 ' + money(de) + '</span>' : '') +
        (di ? '<span class="income">收入 ' + money(di) + '</span>' : '') + '</span></div>';
      groups[date].forEach(function (r) {
        var sign = r.type === 'expense' ? '-' : '+';
        html += '<div class="bill-item" data-id="' + r.id + '">' +
          '<div class="bill-icon">' + renderIcon(getIcon(r.type, r.category)) + '</div>' +
          '<div class="bill-info"><div class="bill-category">' + escapeHtml(r.category) + '</div>' +
          (r.note ? '<div class="bill-note">' + escapeHtml(r.note) + '</div>' : '') + '</div>' +
          '<div class="bill-amount ' + r.type + '">' + sign + money(r.amount) + '</div>' +
          '<button class="bill-delete" data-del="' + r.id + '" aria-label="删除">×</button></div>';
      });
      html += '</div>';
    });
    el.billList.innerHTML = html;
  }
  function renderAll() { renderSummary(); renderList(); }

  // ---------- 记账 ----------
  function switchType(type) {
    state.type = type;
    document.querySelectorAll('.type-btn:not([data-modal-type])').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-type') === type);
    });
    renderCategories();
  }
  function setDateQuick(kind) {
    var d = new Date();
    if (kind === 'yesterday') d.setDate(d.getDate() - 1);
    el.date.value = ymd(d);
    document.querySelectorAll('.date-quick').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-quick') === kind);
    });
  }
  function addRecord() {
    var amount = parseFloat(el.amount.value);
    if (isNaN(amount) || amount <= 0) { showToast('请输入有效金额'); el.amount.focus(); return; }
    amount = Math.round(amount * 100) / 100;
    var date = el.date.value || ymd(new Date());
    var rec = {
      id: uid(), type: state.type, amount: amount,
      category: state.category || '其他', note: el.note.value.trim(),
      date: date, createdAt: new Date().toISOString()
    };
    state.records.push(rec);
    if (saveRecords()) {
      var p = date.split('-');
      state.viewYear = Number(p[0]); state.viewMonth = Number(p[1]) - 1;
      el.amount.value = ''; el.note.value = '';
      renderAll();
      showToast('已记下 ' + money(amount));
    } else { state.records.pop(); }
  }
  function deleteRecord(id) {
    var idx = -1;
    for (var i = 0; i < state.records.length; i++) if (state.records[i].id === id) { idx = i; break; }
    if (idx === -1) return;
    if (!window.confirm('确定删除这笔记录吗？')) return;
    state.records.splice(idx, 1); saveRecords(); renderAll(); showToast('已删除');
  }
  function changeMonth(delta) {
    state.viewMonth += delta;
    if (state.viewMonth < 0) { state.viewMonth = 11; state.viewYear--; }
    if (state.viewMonth > 11) { state.viewMonth = 0; state.viewYear++; }
    renderAll();
  }

  // ---------- 分类管理 ----------
  function openCategoryModal() {
    state.modalType = state.type;
    document.querySelectorAll('[data-modal-type]').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-modal-type') === state.modalType);
    });
    renderCategoryManage();
    el.categoryModal.classList.remove('hidden');
  }
  function renderCategoryManage() {
    var list = state.categories[state.modalType] || [];
    var html = '';
    list.forEach(function (c, i) {
      html += '<div class="cat-manage-item" data-idx="' + i + '">' +
        '<button type="button" class="cm-icon-btn icon-pick-btn" data-pick-idx="' + i + '" title="点击更换图标" data-icon="' + escapeHtml(c.icon) + '">' + renderIcon(c.icon) + '</button>' +
        '<input class="cat-name-input" value="' + escapeHtml(c.name) + '" maxlength="8">' +
        '<button class="cm-del" title="删除">删除</button></div>';
    });
    el.categoryManageList.innerHTML = html;
  }
  function collectCategoryEdits() {
    var items = el.categoryManageList.querySelectorAll('.cat-manage-item');
    var updated = [];
    items.forEach(function (item) {
      var idx = Number(item.getAttribute('data-idx'));
      var old = state.categories[state.modalType][idx];
      var name = item.querySelector('.cat-name-input').value.trim() || old.name;
      var iconBtn = item.querySelector('.cm-icon-btn');
      var icon = iconBtn ? iconBtn.getAttribute('data-icon') : old.icon;
      if (name !== old.name) {
        state.records.forEach(function (r) {
          if (r.type === state.modalType && r.category === old.name) r.category = name;
        });
        saveRecords();
      }
      updated.push({ name: name, icon: icon });
    });
    if (updated.length) state.categories[state.modalType] = updated;
    saveCategories();
  }
  function handleCatListClick(e) {
    // 点击分类的图标按钮 -> 打开图标选择器
    var pickBtn = e.target.closest('.cm-icon-btn');
    if (pickBtn) {
      state.pickTarget = { kind: 'category', idx: Number(pickBtn.getAttribute('data-pick-idx')) };
      openIconPicker(pickBtn.getAttribute('data-icon'));
      return;
    }
    var item = e.target.closest('.cat-manage-item');
    if (!item) return;
    var idx = Number(item.getAttribute('data-idx'));
    if (e.target.classList.contains('cm-del')) {
      var cat = state.categories[state.modalType][idx];
      var used = state.records.filter(function (r) { return r.type === state.modalType && r.category === cat.name; }).length;
      var msg = '确定删除分类「' + cat.name + '」吗？';
      if (used) msg += '\n\n有 ' + used + ' 笔账单使用该分类，它们将被归入「其他」。';
      if (!window.confirm(msg)) return;
      collectCategoryEdits();
      state.categories[state.modalType].splice(idx, 1);
      if (state.categories[state.modalType].length === 0) {
        state.categories[state.modalType].push({ name: '其他', icon: 'ti:dots' });
      }
      state.records.forEach(function (r) {
        if (r.type === state.modalType && r.category === cat.name) r.category = '其他';
      });
      saveRecords(); saveCategories();
      renderCategoryManage(); renderCategories(); renderAll();
      showToast('分类已删除');
    }
  }
  function addCategory() {
    var name = $('newCatName').value.trim();
    var icon = state.newCatIcon || 'ti:dots';
    if (!name) { showToast('请输入分类名称'); return; }
    var exists = state.categories[state.modalType].some(function (c) { return c.name === name; });
    if (exists) { showToast('该分类已存在'); return; }
    collectCategoryEdits();
    state.categories[state.modalType].push({ name: name, icon: icon });
    saveCategories();
    $('newCatName').value = '';
    state.newCatIcon = 'ti:dots';
    updateNewCatIconPreview();
    renderCategoryManage(); renderCategories();
    showToast('已添加分类「' + name + '」');
  }

  // ---------- 图标选择器 ----------
  function updateNewCatIconPreview() {
    var preview = document.querySelector('#newCatIconBtn .pick-icon-preview');
    if (preview) preview.innerHTML = renderIcon(state.newCatIcon || 'ti:dots');
  }
  function openIconPicker(currentIcon) {
    state.iconPickerCurrent = currentIcon || 'ti:dots';
    state.iconPickerFilter = '';
    var search = $('iconSearch');
    if (search) search.value = '';
    renderIconGrid();
    $('iconPickerModal').classList.remove('hidden');
  }
  function renderIconGrid() {
    var grid = $('iconGrid');
    if (!grid) return;
    var lib = (typeof ICON_LIBRARY !== 'undefined' && Array.isArray(ICON_LIBRARY)) ? ICON_LIBRARY : [];
    var q = (state.iconPickerFilter || '').trim().toLowerCase();
    var items = q ? lib.filter(function (it) {
      return it.icon.toLowerCase().indexOf(q) !== -1 || it.label.toLowerCase().indexOf(q) !== -1;
    }) : lib;
    if (!items.length) {
      grid.innerHTML = '<div class="icon-empty">没有匹配的图标</div>';
      return;
    }
    var html = '';
    items.forEach(function (it) {
      var val = ICON_PREFIX + it.icon;
      var active = val === state.iconPickerCurrent ? ' active' : '';
      html += '<button type="button" class="icon-cell' + active + '" data-icon="' + it.icon + '" title="' + escapeHtml(it.label) + '">' +
        '<i class="ti ti-' + it.icon + '"></i><span>' + escapeHtml(it.label) + '</span></button>';
    });
    grid.innerHTML = html;
  }
  function handleIconPick(e) {
    var cell = e.target.closest('.icon-cell');
    if (!cell) return;
    var iconName = cell.getAttribute('data-icon');
    var iconVal = ICON_PREFIX + iconName;
    var target = state.pickTarget;
    if (target && target.kind === 'category') {
      // 先把新图标写到按钮上，再统一收集（否则新图标会被旧值覆盖）
      var btn = el.categoryManageList.querySelector('.cm-icon-btn[data-pick-idx="' + target.idx + '"]');
      if (btn) {
        btn.setAttribute('data-icon', iconVal);
        btn.innerHTML = renderIcon(iconVal);
      }
      collectCategoryEdits();
      renderCategories();
    } else if (target && target.kind === 'new') {
      state.newCatIcon = iconVal;
      updateNewCatIconPreview();
    }
    $('iconPickerModal').classList.add('hidden');
  }

  // ---------- 导入导出 ----------
  function downloadBlob(content, filename, mime) {
    var blob = content instanceof Blob ? content : new Blob([content], { type: mime });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  }
  function exportJSON() {
    var data = { app: '简易记账', version: 1, exportedAt: new Date().toISOString(), records: state.records };
    downloadBlob(JSON.stringify(data, null, 2), '记账备份_' + ymd(new Date()) + '.json', 'application/json;charset=utf-8');
    showToast('已导出 ' + state.records.length + ' 笔（JSON）');
  }
  function toRows() {
    var sorted = state.records.slice().sort(function (a, b) {
      return (a.date + (a.createdAt || '')).localeCompare(b.date + (b.createdAt || ''));
    });
    return sorted.map(function (r) {
      return { '日期': r.date, '类型': r.type === 'expense' ? '支出' : '收入',
        '分类': r.category, '金额': (r.type === 'expense' ? -r.amount : r.amount), '备注': r.note || '' };
    });
  }
  function exportCSV() {
    var keys = ['日期','类型','分类','金额','备注'];
    var rows = [keys];
    toRows().forEach(function (o) { rows.push(keys.map(function (k) { return o[k]; })); });
    var csv = rows.map(function (row) {
      return row.map(function (cell) { return '"' + String(cell).replace(/"/g, '""') + '"'; }).join(',');
    }).join('\r\n');
    downloadBlob('\ufeff' + csv, '记账备份_' + ymd(new Date()) + '.csv', 'text/csv;charset=utf-8');
    showToast('已导出 ' + state.records.length + ' 笔（CSV）');
  }
  function exportXLSX() {
    if (typeof XLSX === 'undefined') { showToast('Excel 组件未加载'); return; }
    var rows = toRows();
    var ws = XLSX.utils.json_to_sheet(rows, { header: ['日期','类型','分类','金额','备注'] });
    ws['!cols'] = [{ wch: 12 }, { wch: 8 }, { wch: 12 }, { wch: 12 }, { wch: 30 }];
    var wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, '账单明细');
    var buf = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    downloadBlob(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
      '记账备份_' + ymd(new Date()) + '.xlsx');
    showToast('已导出 ' + rows.length + ' 笔（Excel）');
  }

  function normalizeDate(date) {
    date = String(date || '').trim();
    var m = date.match(/(\d{4})[\/\-年.](\d{1,2})[\/\-月.](\d{1,2})/);
    if (m) return m[1] + '-' + pad(Number(m[2])) + '-' + pad(Number(m[3]));
    return date;
  }
  function rowsToRecords(rows) {
    var out = [];
    rows.forEach(function (r) {
      var date = normalizeDate(r['日期']);
      var typeStr = String(r['类型'] || '支出').trim();
      var category = String(r['分类'] || '其他').trim() || '其他';
      var amount = Math.abs(parseFloat(r['金额']));
      var note = String(r['备注'] || '').trim();
      if (!date || isNaN(amount) || amount <= 0) return;
      out.push({
        id: uid(), type: typeStr.indexOf('收入') !== -1 ? 'income' : 'expense',
        amount: Math.round(amount * 100) / 100, category: category, note: note,
        date: date, createdAt: new Date().toISOString()
      });
    });
    return out;
  }
  function parseCSVText(text) {
    text = String(text).replace(/^\ufeff/, '');
    var rows = [], row = [], cur = '', inQ = false;
    for (var j = 0; j < text.length; j++) {
      var ch = text[j];
      if (ch === '"') {
        if (inQ && text[j + 1] === '"') { cur += '"'; j++; } else inQ = !inQ;
      } else if (ch === ',' && !inQ) { row.push(cur); cur = ''; }
      else if (ch === '\n' && !inQ) {
        row.push(cur); cur = '';
        if (row.some(function (x) { return x !== ''; })) rows.push(row);
        row = [];
      } else if (ch !== '\r') { cur += ch; }
    }
    if (cur !== '' || row.length) { row.push(cur); if (row.some(function (x) { return x !== ''; })) rows.push(row); }
    if (!rows.length) return [];
    var header = rows[0].map(function (h) { return h.trim(); });
    var out = [];
    for (var k = 1; k < rows.length; k++) {
      var obj = {};
      header.forEach(function (h, i) { obj[h] = rows[k][i] || ''; });
      out.push(obj);
    }
    return out;
  }
  function handleImport(file) {
    var name = (file.name || '').toLowerCase();
    var isXlsx = name.endsWith('.xlsx') || name.endsWith('.xls');
    var finish = function (incoming) {
      if (!incoming.length) { showToast('导入失败：没有找到有效记录'); return; }
      var merge = window.confirm(
        '找到 ' + incoming.length + ' 笔记录。\n\n' +
        '点「确定」= 合并（保留现有，追加导入）\n' +
        '点「取消」= 覆盖（清空现有，只保留导入的）');
      if (merge) {
        var ids = {}; state.records.forEach(function (r) { ids[r.id] = true; });
        incoming.forEach(function (r) { if (!ids[r.id]) { state.records.push(r); ids[r.id] = true; } });
      } else { state.records = incoming; }
      saveRecords(); renderAll();
      showToast('成功导入 ' + incoming.length + ' 笔（' + (merge ? '合并' : '覆盖') + '）');
    };
    if (isXlsx) {
      if (typeof XLSX === 'undefined') { showToast('Excel 组件未加载'); return; }
      var reader = new FileReader();
      reader.onload = function (e) {
        try {
          var wb = XLSX.read(new Uint8Array(e.target.result), { type: 'array' });
          var ws = wb.Sheets[wb.SheetNames[0]];
          var rows = XLSX.utils.sheet_to_json(ws, { defval: '' });
          finish(rowsToRecords(rows));
        } catch (err) { showToast('导入失败：Excel 文件无法解析'); }
      };
      reader.onerror = function () { showToast('导入失败：无法读取文件'); };
      reader.readAsArrayBuffer(file);
    } else {
      var reader2 = new FileReader();
      reader2.onload = function (e) {
        var text = String(e.target.result || '');
        var incoming = [];
        try {
          var t = text.trim();
          if (t.charAt(0) === '{' || t.charAt(0) === '[') {
            var data = JSON.parse(t);
            var arr = Array.isArray(data) ? data : data.records;
            if (!Array.isArray(arr)) throw new Error('bad');
            incoming = arr.map(function (r) {
              if (!r || typeof r !== 'object') return null;
              var amt = Math.abs(Number(r.amount));
              if (!amt || isNaN(amt)) return null;
              return {
                id: String(r.id || uid()),
                type: (r.type === 'income' || String(r.type).indexOf('收入') !== -1) ? 'income' : 'expense',
                amount: Math.round(amt * 100) / 100,
                category: String(r.category || '其他').trim() || '其他',
                note: String(r.note || '').trim(),
                date: normalizeDate(r.date) || ymd(new Date()),
                createdAt: r.createdAt || new Date().toISOString()
              };
            }).filter(Boolean);
          } else {
            incoming = rowsToRecords(parseCSVText(text));
          }
        } catch (err) { showToast('导入失败：文件格式不正确'); return; }
        finish(incoming);
      };
      reader2.onerror = function () { showToast('导入失败：无法读取文件'); };
      reader2.readAsText(file, 'UTF-8');
    }
  }

  // ---------- 在线更新 ----------
  function compareVersion(a, b) {
    var pa = String(a).replace(/^v/, '').split('.').map(Number);
    var pb = String(b).replace(/^v/, '').split('.').map(Number);
    for (var i = 0; i < 3; i++) {
      var x = pa[i] || 0, y = pb[i] || 0;
      if (x > y) return 1; if (x < y) return -1;
    }
    return 0;
  }
  function apiFetch(url) {
    return new Promise(function (resolve, reject) {
      var xhr = new XMLHttpRequest();
      xhr.open('GET', url, true);
      xhr.setRequestHeader('Accept', 'application/vnd.github+json');
      xhr.timeout = 12000;
      xhr.onload = function () {
        if (xhr.status >= 200 && xhr.status < 300) {
          try { resolve(JSON.parse(xhr.responseText)); } catch (e) { reject(e); }
        } else { reject(new Error('HTTP ' + xhr.status)); }
      };
      xhr.onerror = function () { reject(new Error('network')); };
      xhr.ontimeout = function () { reject(new Error('timeout')); };
      xhr.send();
    });
  }
  function fillDownloadUrls(ver, assetName) {
    // 两个平台的 release 附件同名，按 tag 拼出直链；Gitee 供国内下载，GitHub 兜底
    var tag = 'v' + ver;
    var name = assetName || 'ledger.apk';
    return {
      gitee: 'https://gitee.com/' + GITEE_OWNER + '/' + GITEE_REPO + '/releases/download/' + tag + '/' + name,
      github: 'https://github.com/' + REPO_OWNER + '/' + REPO_NAME + '/releases/download/' + tag + '/' + name
    };
  }
  function checkUpdate(manual) {
    var url = 'https://api.github.com/repos/' + REPO_OWNER + '/' + REPO_NAME + '/releases/latest';
    apiFetch(url).then(function (rel) {
      var ver = (rel.tag_name || '').replace(/^v/, '');
      var asset = (rel.assets || []).filter(function (a) { return /\.apk$/i.test(a.name); })[0];
      var urls = fillDownloadUrls(ver, asset ? asset.name : 'ledger.apk');
      state.latestRelease = {
        version: ver,
        url: asset ? asset.browser_download_url : urls.github,
        gitee: urls.gitee,
        github: urls.github,
        notes: rel.body || ''
      };
      if (compareVersion(ver, APP_VERSION) > 0) {
        $('updateTitle').textContent = '发现新版本';
        $('updateVer').textContent = '版本 ' + APP_VERSION + ' → ' + ver;
        $('updateNotes').textContent = (rel.body || '有新版本可用，建议更新。').trim();
        el.updateModal.classList.remove('hidden');
      } else if (manual) {
        showToast('已是最新版本（' + APP_VERSION + '）');
      }
    }).catch(function () {
      if (manual) showToast('检查更新失败：请检查网络后重试');
    });
  }
  function openExternal(url) {
    try {
      if (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Browser) {
        window.Capacitor.Plugins.Browser.open({ url: url }).catch(function () {});
      } else { window.open(url, '_system'); }
    } catch (e) { try { window.open(url, '_system'); } catch (e2) {} }
  }
  function downloadFrom(source) {
    var info = state.latestRelease || {};
    var url = source === 'gitee' ? info.gitee : (info.github || info.url);
    if (!url) { showToast('下载地址不可用'); return; }
    openExternal(url);
    showToast(source === 'gitee' ? '已从 Gitee 打开下载' : '已从 GitHub 打开下载');
    el.updateModal.classList.add('hidden');
  }
  function downloadUpdate() { downloadFrom('gitee'); }

  // ---------- 弹窗通用 ----------
  function bindClose() {
    document.querySelectorAll('[data-close]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-close');
        // 关闭分类弹窗时保存用户改动的图标/名称，否则改了直接关会丢失
        if (id === 'categoryModal' && typeof collectCategoryEdits === 'function') collectCategoryEdits();
        $(id).classList.add('hidden');
      });
    });
  }

  // ---------- 事件绑定 ----------
  document.querySelectorAll('.type-btn:not([data-modal-type])').forEach(function (btn) {
    btn.addEventListener('click', function () { switchType(btn.getAttribute('data-type')); });
  });
  el.categoryGrid.addEventListener('click', function (e) {
    var item = e.target.closest('.category-item');
    if (!item) return;
    state.category = item.getAttribute('data-cat'); renderCategories();
  });
  el.saveBtn.addEventListener('click', addRecord);
  el.billList.addEventListener('click', function (e) {
    var del = e.target.closest('[data-del]');
    if (del) deleteRecord(del.getAttribute('data-del'));
  });
  $('prevMonth').addEventListener('click', function () { changeMonth(-1); });
  $('nextMonth').addEventListener('click', function () { changeMonth(1); });
  document.querySelectorAll('.date-quick').forEach(function (b) {
    b.addEventListener('click', function () { setDateQuick(b.getAttribute('data-quick')); });
  });
  el.date.addEventListener('change', function () {
    document.querySelectorAll('.date-quick').forEach(function (b) { b.classList.remove('active'); });
  });

  $('manageCatBtn').addEventListener('click', openCategoryModal);
  document.querySelectorAll('[data-modal-type]').forEach(function (b) {
    b.addEventListener('click', function () {
      collectCategoryEdits();
      state.modalType = b.getAttribute('data-modal-type');
      document.querySelectorAll('[data-modal-type]').forEach(function (x) { x.classList.toggle('active', x === b); });
      renderCategoryManage();
    });
  });
  el.categoryManageList.addEventListener('click', handleCatListClick);
  $('addCatBtn').addEventListener('click', addCategory);
  $('newCatIconBtn').addEventListener('click', function () {
    state.pickTarget = { kind: 'new' };
    openIconPicker(state.newCatIcon || 'ti:dots');
  });
  $('iconGrid').addEventListener('click', handleIconPick);
  $('iconSearch').addEventListener('input', function (e) {
    state.iconPickerFilter = e.target.value;
    renderIconGrid();
  });

  $('exportBtn').addEventListener('click', function () {
    if (!state.records.length) { showToast('还没有记录可导出'); return; }
    el.exportModal.classList.remove('hidden');
  });
  document.querySelectorAll('[data-export]').forEach(function (b) {
    b.addEventListener('click', function () {
      var f = b.getAttribute('data-export');
      el.exportModal.classList.add('hidden');
      if (f === 'json') exportJSON(); else if (f === 'xlsx') exportXLSX(); else exportCSV();
    });
  });
  var importFile = $('importFile');
  $('importBtn').addEventListener('click', function () { importFile.click(); });
  importFile.addEventListener('change', function () {
    if (importFile.files && importFile.files[0]) { handleImport(importFile.files[0]); importFile.value = ''; }
  });

  $('checkUpdateBtn').addEventListener('click', function () { checkUpdate(true); });
  $('downloadUpdateBtn').addEventListener('click', downloadUpdate);
  $('downloadGithubBtn').addEventListener('click', function () { downloadFrom('github'); });
  $('laterUpdateBtn').addEventListener('click', function () { el.updateModal.classList.add('hidden'); });
  bindClose();

  el.amount.addEventListener('keydown', function (e) { if (e.key === 'Enter') addRecord(); });

  // ---------- 初始化 ----------
  function init() {
    loadRecords(); loadCategories();
    var now = new Date();
    state.viewYear = now.getFullYear(); state.viewMonth = now.getMonth();
    el.date.value = ymd(now);
    var todayBtn = document.querySelector('.date-quick[data-quick="today"]');
    if (todayBtn) todayBtn.classList.add('active');
    el.versionLabel.textContent = '版本 ' + APP_VERSION;
    updateNewCatIconPreview();
    renderCategories(); renderAll();
    setTimeout(function () { checkUpdate(false); }, 1500);
  }
  init();
})();
