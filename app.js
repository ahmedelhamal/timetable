(function () {
  var T = window.TIMETABLE;
  var L = window.LESSONS || {};
  var state = { grade: null };

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function $(id) { return document.getElementById(id); }
  function parseISO(iso) {
    var p = iso.split('-');
    return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
  }
  function isoOf(d) { return d.toISOString().slice(0, 10); }
  function addDays(iso, n) {
    var d = parseISO(iso);
    d.setUTCDate(d.getUTCDate() + n);
    return isoOf(d);
  }
  function cairoTodayISO() {
    try {
      var parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit'
      }).formatToParts(new Date());
      var o = {};
      parts.forEach(function (p) { o[p.type] = p.value; });
      return o.year + '-' + o.month + '-' + o.day;
    } catch (e) {
      var d = new Date();
      return isoOf(new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())));
    }
  }
  function shortDate(dateAr) { return String(dateAr || '').replace(' 2027', '').replace(' 2026', ''); }
  function hourNum(h) {
    var m = /^(\d+)/.exec(String(h || ''));
    return m ? parseInt(m[1], 10) : 99;
  }

  var TODAY = (function () {
    var m = /[?&]today=(\d{4}-\d{2}-\d{2})/.exec(location.search || '');
    return m ? m[1] : cairoTodayISO();
  })();

  function gradeObj() {
    for (var i = 0; i < T.grades.length; i++) if (T.grades[i].name === state.grade) return T.grades[i];
    return null;
  }
  function daysOfGrade() { return T.days[state.grade] || []; }

  function hasLessons(gradeName) {
    for (var k in L) {
      if (k.indexOf('|' + gradeName + '|') > -1) return true;
    }
    return false;
  }

  var WITH_LESSONS = false;
  var MAP = {};

  /* حصص كل مجموعة بالترتيب + رقم كل حصة */
  function buildMap() {
    var g = gradeObj();
    var out = {};
    g.groups.forEach(function (gr) {
      var list = [];
      daysOfGrade().forEach(function (d) {
        var slot = null;
        for (var i = 0; i < d.slots.length; i++) {
          var s = d.slots[i];
          if (s.group !== gr) continue;
          if (s.type !== 'حصة' && s.moved_to) continue; /* حصة اتنقلت من اليوم ده */
          slot = s;
          break;
        }
        if (slot) list.push({ date: d.date, hour: slot.hour });
      });
      var m = {};
      list.forEach(function (s, i) { m[s.date] = { date: s.date, hour: s.hour, no: i + 1 }; });
      out[gr] = m;
    });
    return out;
  }

  function labelOf(session, gr) {
    if (!WITH_LESSONS) return '';
    if (session.no <= 3) return session.no === 3 ? 'آخر حصة شرح' : 'شرح في المنهج';
    var les = L[session.date + '|' + state.grade + '|' + gr];
    if (les && les.from_page && les.to_page) {
      return 'من صفحة ' + les.from_page + ' لصفحة ' + les.to_page;
    }
    return 'الصفحات لسه';
  }

  /* مواعيد يوم واحد مدمجة: كل ميعاد أو أكتر ليه نفس الصفحات = سطر واحد */
  function entriesFor(date) {
    var g = gradeObj();
    var buckets = [];
    g.groups.forEach(function (gr) {
      var s = MAP[gr] && MAP[gr][date];
      if (!s) return;
      var lbl = labelOf(s, gr);
      var b = null;
      for (var i = 0; i < buckets.length; i++) if (buckets[i].label === lbl) { b = buckets[i]; break; }
      if (!b) { b = { label: lbl, hours: [] }; buckets.push(b); }
      b.hours.push(s.hour);
    });
    buckets.forEach(function (b) {
      b.hours.sort(function (x, y) { return hourNum(x) - hourNum(y); });
    });
    buckets.sort(function (a, b) { return hourNum(a.hours[0]) - hourNum(b.hours[0]); });
    return buckets;
  }

  function hoursText(hours) { return hours.join(' و'); }

  /* ---------- اختيار السنة ---------- */
  function renderPicker() {
    if (!state.grade) {
      $('pickerQ').textContent = 'انت في سنة كام؟';
      $('pickerGrid').className = 'picker__grid' + (T.grades.length === 3 ? ' is-3' : '');
      $('pickerGrid').innerHTML = T.grades.map(function (x) {
        return '<button class="gbtn" type="button" data-v="' + esc(x.name) + '">' + esc(x.name) + '</button>';
      }).join('');
      $('pickerGrid').querySelectorAll('.gbtn').forEach(function (b) {
        b.addEventListener('click', function () {
          state.grade = b.getAttribute('data-v');
          render();
          window.scrollTo({ top: 0 });
        });
      });
      $('picker').hidden = false;
      $('app').hidden = true;
      return;
    }
    $('picker').hidden = true;
    $('app').hidden = false;
  }

  /* ---------- بلوك النهاردة ---------- */
  function renderToday() {
    var g = gradeObj();
    var entries = entriesFor(TODAY);
    var examDate = g.maths_exam_date;
    var html = '';

    html += '<div class="today__top"><span>النهاردة</span><span>' + esc(dayLabelOf(TODAY)) + '</span></div>';

    if (TODAY < T.meta.date_from) {
      html += '<p class="today__hour">' + esc(shortDate(daysOfGrade()[0].date_ar)) + '</p>';
      html += '<p class="today__main">الجدول يبدأ هنا</p>';
    } else if (TODAY > T.meta.date_to) {
      html += '<p class="today__main" style="margin-top:14px">خلصت حصص المراجعة</p>';
    } else if (examDate && TODAY === examDate) {
      html += '<p class="today__main" style="margin-top:14px">امتحان الرياضيات</p>';
      html += '<p class="today__sub">' + esc(dayLabelOf(TODAY)) + ' — بالتوفيق</p>';
    } else if (entries.length === 1) {
      var e = entries[0];
      html += '<p class="today__hour">' + esc(hoursText(e.hours)) + '</p>';
      if (e.label) html += '<p class="today__main">' + esc(e.label) + '</p>';
      else html += '<p class="today__sub">الصفحات لسه تتحط</p>';
    } else if (entries.length > 1) {
      html += '<div class="today__slots">' + entries.map(function (x) {
        return '<div class="tentry">' +
          '<span class="tentry__hour">' + esc(hoursText(x.hours)) + '</span>' +
          (x.label ? '<span class="tentry__what">' + esc(x.label) + '</span>' : '') +
          '</div>';
      }).join('') + '</div>';
    } else {
      html += '<p class="today__main" style="margin-top:14px">مفيش حصة النهاردة</p>';
    }

    /* بكرة */
    var tmr = addDays(TODAY, 1);
    var tEntries = entriesFor(tmr);
    var tmrText;
    if (tEntries.length) {
      tmrText = 'بكرة: ' + tEntries.map(function (x) {
        return hoursText(x.hours) + (x.label ? ' · ' + x.label : '');
      }).join('  —  ');
    } else if (examDate && tmr === examDate) {
      tmrText = 'بكرة: امتحان الرياضيات';
    } else {
      tmrText = 'بكرة: مفيش حصة';
    }
    html += '<div class="today__next">' + esc(tmrText) + '</div>';

    $('todayCard').innerHTML = html;
  }

  function dayLabelOf(iso) {
    var d = daysOfGrade().filter(function (x) { return x.date === iso; })[0];
    if (d) return shortDate(d.date_ar);
    try {
      return new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
        timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long'
      }).format(parseISO(iso));
    } catch (e) { return iso; }
  }

  /* ---------- سطر الامتحان ---------- */
  function renderExamLine() {
    var g = gradeObj();
    var el = $('examLine');
    if (g.maths_exam_date) {
      el.textContent = 'امتحان الرياضيات: ' + dayLabelOf(g.maths_exam_date);
    } else {
      el.innerHTML = 'يوم امتحان الرياضيات لسه مش معلن' +
        (WITH_LESSONS ? '' : '<span class="subline">صفحات الملزمة لسه مش معلنة</span>');
    }
    el.hidden = false;
  }

  /* ---------- قائمة الأيام ---------- */
  function renderDays() {
    var g = gradeObj();
    var examDate = g.maths_exam_date;
    var rows = [];
    var hasExamRow = false;

    daysOfGrade().forEach(function (d) {
      var entries = entriesFor(d.date);
      if (!entries.length) return;
      var isExam = !!(examDate && d.date === examDate);
      if (isExam) hasExamRow = true;
      rows.push({
        date: d.date,
        html: '<li class="day' + (isExam ? ' is-exam' : '') + '">' +
          '<span class="day__date">' + esc(shortDate(d.date_ar)) + '</span>' +
          '<span class="day__slots">' + entries.map(function (x) {
            return '<span class="slot">' +
              '<span class="slot__hour">' + esc(hoursText(x.hours)) + '</span>' +
              (x.label ? '<span class="slot__what">' + esc(x.label) + '</span>' : '') +
              '</span>';
          }).join('') + '</span></li>'
      });
    });

    if (examDate && !hasExamRow) {
      rows.push({
        date: examDate,
        html: '<li class="day is-exam">' +
          '<span class="day__date">' + esc(dayLabelOf(examDate)) + '</span>' +
          '<span class="day__slots"><span class="slot">' +
          '<span class="slot__what">امتحان رياضيات</span></span></span></li>'
      });
    }

    rows.sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    var html = rows.map(function (r) { return r.html; }).join('');
    html += '<li class="done">خلصت حصص المراجعة ✓</li>';
    $('daysList').innerHTML = html;
  }

  function renderNotice() {
    var g = gradeObj();
    var from = shortDate(daysOfGrade()[0].date_ar);
    var txt;
    if (g.maths_exam_date) {
      txt = 'الجدول من ' + from + ' لحد امتحان الرياضيات' +
        '<span class="nowrap">&nbsp;·&nbsp;' + esc(dayLabelOf(g.maths_exam_date)) + '</span>';
    } else {
      txt = 'الجدول من ' + from + ' لحد آخر حصة مراجعة';
    }
    $('notice').innerHTML = txt;
  }

  function renderBar() {
    $('barWho').textContent = state.grade;
    $('backBtn').onclick = function () {
      state.grade = null;
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
  }

  function render() {
    if (!state.grade) {
      renderPicker();
      return;
    }
    WITH_LESSONS = hasLessons(state.grade);
    MAP = buildMap();
    renderPicker();
    renderNotice();
    renderBar();
    renderToday();
    renderExamLine();
    renderDays();
  }

  /* اللينك الأساسي بيفتح على سؤال الصف دايمًا — الاختصار ?g=N بس لما يكون في اللينك */
  try { localStorage.removeItem('mt.v8.sel'); localStorage.removeItem('mt.v9.grade'); } catch (e) {}
  var qg = /[?&]g=(\d+)/.exec(location.search || '');
  if (qg) {
    var gi = parseInt(qg[1], 10) - 1;
    if (T.grades[gi]) state.grade = T.grades[gi].name;
  }
  render();
})();
