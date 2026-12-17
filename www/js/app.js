(function () {
  'use strict';

  // ---------- 分类配置 ----------
  var CATEGORIES = {
    expense: [
      { name: '餐饮', icon: '🍚' }, { name: '交通', icon: '🚌' },
      { name: '购物', icon: '🛍️' }, { name: '居住', icon: '🏠' },
      { name: '娱乐', icon: '🎮' }, { name: '医疗', icon: '💊' },
      { name: '教育', icon: '📚' }, { name: '人情', icon: '🎁' },
      { name: '通讯', icon: '📱' }, { name: '其他', icon: '📌' }
    ],
    income: [
      { name: '工资', icon: '💰' }, { name: '奖金', icon: '🏆' },
      { name: '兼职', icon: '💼' }, { name: '理财', icon: '📈' },
      { name: '红包', icon: '🧧' }, { name: '报销', icon: '🧾' },
      { name: '其他', icon: '📌' }
    ]
  };

  var STORAGE_KEY = 'ledger_records_v1';

  // ---------- 状态 ----------
  var state = {
    records: [],
    type: 'expense',
    category: '餐饮',
    viewYear: 0,
    viewMonth: 0
  };

  // ---------- DOM ----------
  var el = {
    amount: document.getElementById('amount'),
    date: document.getElementById('date'),
    note: document.getElementById('note'),
    categoryGrid: document.getElementById('categoryGrid'),
    billList: document.getElementById('billList'),
    currentMonth: document.getElementById('currentMonth'),
    monthExpense: document.getElementById('monthExpense'),
    monthIncome: document.getElementById('monthIncome'),
    monthBalance: document.getElementById('monthBalance'),
    recordCount: document.getElementById('recordCount'),
    saveBtn: document.getElementById('saveBtn'),
    toast: document.getElementById('toast')
  };

  // ---------- 工具函数 ----------
  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function money(n) {
    return '¥' + Number(n).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function pad(n) { return n < 10 ? '0' + n : '' + n; }

  function ymd(date) {
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
  }

  function showToast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add('show');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(function () { el.toast.classList.remove('show'); }, 2200);
  }

  function getIcon(type, category) {
    var list = CATEGORIES[type] || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].name === category) return list[i].icon;
    }
    return '📌';
  }

  // ---------- 存储 ----------
  function load() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      state.records = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(state.records)) state.records = [];
    } catch (e) {
      state.records = [];
    }
  }

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.records));
      return true;
    } catch (e) {
      showToast('保存失败：存储空间不足');
      return false;
    }
  }

  // ---------- 渲染 ----------
  function renderCategories() {
    var list = CATEGORIES[state.type];
    if (list.map(function (c) { return c.name; }).indexOf(state.category) === -1) {
      state.category = list[0].name;
    }
    var html = '';
    list.forEach(function (c) {
      var active = c.name === state.category ? ' active' : '';
      html += '<div class="category-item' + active + '" data-cat="' + c.name + '">' +
        '<span class="cat-icon">' + c.icon + '</span>' +
        '<span class="cat-name">' + c.name + '</span></div>';
    });
    el.categoryGrid.innerHTML = html;
  }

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

  function renderList() {
    var prefix = state.viewYear + '-' + pad(state.viewMonth + 1);
    var monthRecords = state.records.filter(function (r) {
      return r.date && r.date.indexOf(prefix) === 0;
    });

    el.recordCount.textContent = monthRecords.length ? '共 ' + monthRecords.length + ' 笔' : '';

    if (!monthRecords.length) {
      el.billList.innerHTML = '<div class="empty-state"><div class="empty-icon">📒</div>' +
        '<p>这个月还没有记录，记下第一笔吧</p></div>';
      return;
    }

    // 按日期分组
    var groups = {};
    monthRecords.forEach(function (r) {
      if (!groups[r.date]) groups[r.date] = [];
      groups[r.date].push(r);
    });
    var dates = Object.keys(groups).sort().reverse();

    var html = '';
    dates.forEach(function (date) {
      var dayExpense = 0, dayIncome = 0;
      groups[date].forEach(function (r) {
        if (r.type === 'expense') dayExpense += r.amount;
        else if (r.type === 'income') dayIncome += r.amount;
      });
      html += '<div class="day-group">';
      html += '<div class="day-header"><span>' + formatDate(date) + '</span>' +
        '<span class="day-total">' +
        (dayExpense ? '<span class="expense">支出 ' + money(dayExpense) + '</span>' : '') +
        (dayIncome ? '<span class="income">收入 ' + money(dayIncome) + '</span>' : '') +
        '</span></div>';
      groups[date].forEach(function (r) {
        var sign = r.type === 'expense' ? '-' : '+';
        html += '<div class="bill-item" data-id="' + r.id + '">' +
          '<div class="bill-icon">' + getIcon(r.type, r.category) + '</div>' +
          '<div class="bill-info">' +
          '<div class="bill-category">' + escapeHtml(r.category) + '</div>' +
          (r.note ? '<div class="bill-note">' + escapeHtml(r.note) + '</div>' : '') +
          '</div>' +
          '<div class="bill-amount ' + r.type + '">' + sign + money(r.amount) + '</div>' +
          '<button class="bill-delete" data-del="' + r.id + '" aria-label="删除">×</button>' +
          '</div>';
      });
      html += '</div>';
    });
    el.billList.innerHTML = html;
  }

  function formatDate(dateStr) {
    var parts = dateStr.split('-');
    var d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    var week = ['周日','周一','周二','周三','周四','周五','周六'][d.getDay()];
    var label = Number(parts[1]) + '月' + Number(parts[2]) + '日';
    var today = ymd(new Date());
    if (dateStr === today) label = '今天 · ' + label;
    return label + ' ' + week;
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function renderAll() {
    renderSummary();
    renderList();
  }

  // ---------- 交互 ----------
  function switchType(type) {
    state.type = type;
    document.querySelectorAll('.type-btn').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-type') === type);
    });
    renderCategories();
  }

  function addRecord() {
    var amount = parseFloat(el.amount.value);
    if (isNaN(amount) || amount <= 0) {
      showToast('请输入有效金额');
      el.amount.focus();
      return;
    }
    amount = Math.round(amount * 100) / 100;
    var date = el.date.value || ymd(new Date());
    var record = {
      id: uid(),
      type: state.type,
      amount: amount,
      category: state.category,
      note: el.note.value.trim(),
      date: date,
      createdAt: new Date().toISOString()
    };
    state.records.push(record);
    if (save()) {
      // 跳到记录所在月份
      var parts = date.split('-');
      state.viewYear = Number(parts[0]);
      state.viewMonth = Number(parts[1]) - 1;
      el.amount.value = '';
      el.note.value = '';
      renderCategories();
      renderAll();
      showToast('已记下 ' + money(amount));
    } else {
      state.records.pop();
    }
  }

  function deleteRecord(id) {
    var idx = -1;
    for (var i = 0; i < state.records.length; i++) {
      if (state.records[i].id === id) { idx = i; break; }
    }
    if (idx === -1) return;
    if (!window.confirm('确定删除这笔记录吗？')) return;
    state.records.splice(idx, 1);
    save();
    renderAll();
    showToast('已删除');
  }

  function changeMonth(delta) {
    state.viewMonth += delta;
    if (state.viewMonth < 0) { state.viewMonth = 11; state.viewYear--; }
    if (state.viewMonth > 11) { state.viewMonth = 0; state.viewYear++; }
    renderAll();
  }

  // ---------- 导入导出 ----------
  function downloadFile(content, filename, mime) {
    var blob = new Blob([content], { type: mime });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function exportJSON() {
    var data = {
      app: '简易记账',
      version: 1,
      exportedAt: new Date().toISOString(),
      records: state.records
    };
    var name = '记账备份_' + ymd(new Date()) + '.json';
    downloadFile(JSON.stringify(data, null, 2), name, 'application/json;charset=utf-8');
    showToast('已导出 ' + state.records.length + ' 笔到 ' + name);
  }

  function exportCSV() {
    var rows = [['日期','类型','分类','金额','备注']];
    var sorted = state.records.slice().sort(function (a, b) {
      return (a.date + a.createdAt).localeCompare(b.date + b.createdAt);
    });
    sorted.forEach(function (r) {
      rows.push([
        r.date,
        r.type === 'expense' ? '支出' : '收入',
        r.category,
        (r.type === 'expense' ? '-' : '') + r.amount.toFixed(2),
        r.note || ''
      ]);
    });
    var csv = rows.map(function (row) {
      return row.map(function (cell) {
        return '"' + String(cell).replace(/"/g, '""') + '"';
      }).join(',');
    }).join('\r\n');
    // BOM 让 Excel/WPS 正确识别中文
    var name = '记账备份_' + ymd(new Date()) + '.csv';
    downloadFile('\ufeff' + csv, name, 'text/csv;charset=utf-8');
    showToast('已导出 ' + sorted.length + ' 笔到 ' + name);
  }

  function parseCSV(text) {
    text = text.replace(/^\ufeff/, '');
    var lines = [], cur = '', inQuote = false;
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (c === '"') {
        if (inQuote && text[i + 1] === '"') { cur += '"'; i++; }
        else inQuote = !inQuote;
      } else if (c === ',' && !inQuote) {
        lines.push(cur); cur = '';
      } else if ((c === '\n' || c === '\r') && !inQuote) {
        if (c === '\r' && text[i + 1] === '\n') i++;
        lines.push(cur); cur = '';
        if (lines.length && lines[lines.length - 1] !== '') {
          // row boundary handled below
        }
      } else {
        cur += c;
      }
    }
    if (cur !== '') lines.push(cur);
    // 重新按行分组
    var rows = [], row = [];
    // 上面的简单解析把换行也当分隔符了，改用逐字符状态机重解析
    rows = [];
    row = []; cur = ''; inQuote = false;
    for (var j = 0; j < text.length; j++) {
      var ch = text[j];
      if (ch === '"') {
        if (inQuote && text[j + 1] === '"') { cur += '"'; j++; }
        else inQuote = !inQuote;
      } else if (ch === ',' && !inQuote) {
        row.push(cur); cur = '';
      } else if (ch === '\n' && !inQuote) {
        row.push(cur); cur = '';
        if (row.some(function (x) { return x !== ''; })) rows.push(row);
        row = [];
      } else if (ch === '\r') {
        // ignore
      } else {
        cur += ch;
      }
    }
    if (cur !== '' || row.length) {
      row.push(cur);
      if (row.some(function (x) { return x !== ''; })) rows.push(row);
    }
    if (!rows.length) return [];
    var header = rows[0];
    var idx = {};
    header.forEach(function (h, i) { idx[h.trim()] = i; });
    var records = [];
    for (var k = 1; k < rows.length; k++) {
      var r = rows[k];
      var date = (idx['日期'] !== undefined ? r[idx['日期']] : '').trim();
      var typeStr = (idx['类型'] !== undefined ? r[idx['类型']] : '支出').trim();
      var category = (idx['分类'] !== undefined ? r[idx['分类']] : '其他').trim() || '其他';
      var amountStr = (idx['金额'] !== undefined ? r[idx['金额']] : '0').trim();
      var note = (idx['备注'] !== undefined ? r[idx['备注']] : '').trim();
      var amount = Math.abs(parseFloat(amountStr));
      if (!date || isNaN(amount) || amount <= 0) continue;
      // 归一化日期
      var dm = date.match(/(\d{4})[\/\-年](\d{1,2})[\/\-月](\d{1,2})/);
      if (dm) date = dm[1] + '-' + pad(Number(dm[2])) + '-' + pad(Number(dm[3]));
      records.push({
        id: uid(),
        type: typeStr.indexOf('收入') !== -1 ? 'income' : 'expense',
        amount: Math.round(amount * 100) / 100,
        category: category,
        note: note,
        date: date,
        createdAt: new Date().toISOString()
      });
    }
    return records;
  }

  function handleImport(file) {
    var reader = new FileReader();
    reader.onload = function (e) {
      var text = String(e.target.result || '');
      var incoming = [];
      var isMerge = false;
      try {
        var trimmed = text.trim();
        if (trimmed.charAt(0) === '{' || trimmed.charAt(0) === '[') {
          var data = JSON.parse(trimmed);
          var arr = Array.isArray(data) ? data : data.records;
          if (!Array.isArray(arr)) throw new Error('格式不正确');
          incoming = arr.map(normalizeRecord).filter(Boolean);
        } else {
          incoming = parseCSV(text);
          isMerge = true;
        }
      } catch (err) {
        showToast('导入失败：文件格式不正确');
        return;
      }
      if (!incoming.length) {
        showToast('导入失败：没有找到有效记录');
        return;
      }

      var mode = window.confirm(
        '找到 ' + incoming.length + ' 笔记录。\n\n' +
        '点「确定」= 合并（保留现有数据，追加导入）\n' +
        '点「取消」= 覆盖（清空现有数据，只保留导入的）'
      );
      if (mode) {
        // 合并：按 id 去重
        var existingIds = {};
        state.records.forEach(function (r) { existingIds[r.id] = true; });
        incoming.forEach(function (r) {
          if (!existingIds[r.id]) { state.records.push(r); existingIds[r.id] = true; }
        });
      } else {
        state.records = incoming;
      }
      save();
      renderAll();
      showToast('成功导入 ' + incoming.length + ' 笔记录' + (mode ? '（已合并）' : '（已覆盖）'));
    };
    reader.onerror = function () { showToast('导入失败：无法读取文件'); };
    reader.readAsText(file, 'UTF-8');
  }

  function normalizeRecord(r) {
    if (!r || typeof r !== 'object') return null;
    var amount = Math.abs(Number(r.amount));
    if (!amount || isNaN(amount)) return null;
    var date = String(r.date || '').trim();
    if (!date) date = ymd(new Date());
    var type = (r.type === 'income' || String(r.type).indexOf('收入') !== -1) ? 'income' : 'expense';
    var category = String(r.category || '其他').trim() || '其他';
    return {
      id: String(r.id || uid()),
      type: type,
      amount: Math.round(amount * 100) / 100,
      category: category,
      note: String(r.note || '').trim(),
      date: date,
      createdAt: r.createdAt || new Date().toISOString()
    };
  }

  // ---------- 事件绑定 ----------
  document.querySelectorAll('.type-btn').forEach(function (btn) {
    btn.addEventListener('click', function () { switchType(btn.getAttribute('data-type')); });
  });
  el.categoryGrid.addEventListener('click', function (e) {
    var item = e.target.closest('.category-item');
    if (!item) return;
    state.category = item.getAttribute('data-cat');
    renderCategories();
  });
  el.saveBtn.addEventListener('click', addRecord);
  el.billList.addEventListener('click', function (e) {
    var del = e.target.closest('[data-del]');
    if (del) deleteRecord(del.getAttribute('data-del'));
  });
  document.getElementById('prevMonth').addEventListener('click', function () { changeMonth(-1); });
  document.getElementById('nextMonth').addEventListener('click', function () { changeMonth(1); });
  document.getElementById('exportBtn').addEventListener('click', function () {
    if (!state.records.length) { showToast('还没有记录可导出'); return; }
    window.confirm('点「确定」导出 JSON 备份（可原样恢复）\n点「取消」导出 CSV 表格（可用 Excel 打开）') ? exportJSON() : exportCSV();
  });
  var importFile = document.getElementById('importFile');
  document.getElementById('importBtn').addEventListener('click', function () { importFile.click(); });
  importFile.addEventListener('change', function () {
    if (importFile.files && importFile.files[0]) {
      handleImport(importFile.files[0]);
      importFile.value = '';
    }
  });
  el.amount.addEventListener('keydown', function (e) { if (e.key === 'Enter') addRecord(); });

  // ---------- 初始化 ----------
  function init() {
    load();
    var now = new Date();
    state.viewYear = now.getFullYear();
    state.viewMonth = now.getMonth();
    el.date.value = ymd(now);
    renderCategories();
    renderAll();
  }
  init();
})();
