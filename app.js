(function () {
  var T = window.TIMETABLE;
  var L = window.LESSONS || {};
  var KEY_G = 'mt.v7.grade';
  var KEY_GR = 'mt.v7.group';

  var state = { grade: null, group: null };

  /* ---------- helpers ---------- */
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
  function $(id) { return document.getElementById(id); }
  function parseISO(iso) {
    var p = iso.split('-');
    return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
  }
  function isoOf(d) {
    return d.toISOString().slice(0, 10);
  }
  function weekStartISO(iso) {
    var d = parseISO(iso);
    var off = (d.getUTCDay() + 1) % 7; // الأسبوع يبدأ السبت
    d.setUTCDate(d.getUTCDate() - off);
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
  function todayLabel(iso) {
    try {
      return new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
        timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long'
      }).format(parseISO(iso));
    } catch (e) { return ''; }
  }
  function pluralSlots(n) {
    if (!n) return 'مفيش حصص';
    if (n === 1) return 'حصة واحدة';
    if (n === 2) return 'حصتان';
    if (n <= 10) return n + ' حصص';
    return n + ' حصة';
  }
  function shortDate(dateAr) { return String(dateAr || '').replace(' 2027', '').replace(' 2026', ''); }
  function hoursHTML(slots) {
    return '<span class="hours">' + slots.map(function (s) {
      return '<span class="hchip">' + esc(s.hour) + '</span>';
    }).join('') + '</span>';
  }
  function subjectsText(exam) {
    if (!exam) return '';
    if (exam.subjects && exam.subjects.length) return exam.subjects.join(' + ');
    return 'المواد لسه مش معلنة';
  }

  var grade = function () {
    for (var i = 0; i < T.grades.length; i++) if (T.grades[i].name === state.grade) return T.grades[i];
    return null;
  };
  function daysOfGrade() { return T.days[state.grade] || []; }
  function slotsFor(slots) {
    if (!state.group) return slots || [];
    return (slots || []).filter(function (s) { return s.group === state.group; });
  }

  /* ---------- picker ---------- */
  function renderPicker() {
    var grid = $('pickerGrid');
    grid.innerHTML = T.grades.map(function (g) {
      return '<button class="grade-btn" type="button" data-grade="' + esc(g.name) + '">' +
        esc(g.name) + '<span>' + esc(g.stage) + '</span></button>';
    }).join('');
    grid.querySelectorAll('.grade-btn').forEach(function (b) {
      b.addEventListener('click', function () { chooseGrade(b.getAttribute('data-grade')); });
    });
  }

  function chooseGrade(name) {
    state.grade = name;
    state.group = null;
    try { localStorage.setItem(KEY_G, name); localStorage.removeItem(KEY_GR); } catch (e) {}
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ---------- top bar + group chips ---------- */
  function renderTopbar() {
    var g = grade();
    $('topbarGrade').innerHTML = esc(state.grade) +
      '<small>' + (state.group ? esc(state.group) : (g.groups.length > 1 ? 'كل المجموعات' : 'المجموعة الوحيدة')) + '</small>';
    $('changeGrade').onclick = function () {
      state.grade = null; state.group = null;
      try { localStorage.removeItem(KEY_G); localStorage.removeItem(KEY_GR); } catch (e) {}
      render();
    };
  }

  function renderGroupChips() {
    var g = grade();
    var old = document.getElementById('groupChips');
    if (old) old.remove();
    if (!g || g.groups.length < 2) return;
    var wrap = document.createElement('div');
    wrap.id = 'groupChips';
    wrap.className = 'chips';
    wrap.innerHTML = '<span class="chips__label">مجموعتك</span>' +
      '<button class="chip' + (state.group ? '' : ' is-on') + '" data-group="">كل المجموعات</button>' +
      g.groups.map(function (gr) {
        return '<button class="chip' + (state.group === gr ? ' is-on' : '') + '" data-group="' + esc(gr) + '">' + esc(gr) + '</button>';
      }).join('');
    wrap.querySelectorAll('.chip').forEach(function (c) {
      c.addEventListener('click', function () {
        state.group = c.getAttribute('data-group') || null;
        try {
          if (state.group) localStorage.setItem(KEY_GR, state.group);
          else localStorage.removeItem(KEY_GR);
        } catch (e) {}
        render();
      });
    });
    var today = $('todayCard');
    today.parentNode.insertBefore(wrap, today);
  }

  /* ---------- بلوك النهاردة ---------- */
  function nextDayWithSlots(afterISO) {
    var days = daysOfGrade();
    for (var i = 0; i < days.length; i++) {
      if (days[i].date > afterISO && slotsFor(days[i].slots).length) return days[i];
    }
    return null;
  }

  function lessonFor(dateISO, slot) {
    return L[dateISO + '|' + state.grade + '|' + (slot ? slot.group : '')] || null;
  }

  function renderToday() {
    var box = $('todayCard');
    var today = TODAY;
    var day = daysOfGrade().filter(function (d) { return d.date === today; })[0];
    var html = '';
    var slots = day ? slotsFor(day.slots) : [];

    html += '<div class="today__top"><span>النهاردة</span><span>' + esc(todayLabel(TODAY)) + '</span></div>';

    if (!day) {
      var first = nextDayWithSlots(today);
      if (today < T.meta.date_from) {
        var start = daysOfGrade()[0];
        html += '<h2 class="today__title">الجدول يبدأ ' + esc(shortDate(start.date_ar)) + '</h2>' +
          '<p class="today__meta">لسه مفيش حصص النهاردة.</p>';
        if (first) {
          html += '<div class="today__box"><div class="today__row"><span>أول حصة</span>' +
            '<span>' + esc(shortDate(first.date_ar)) + ' ' + hoursHTML(slotsFor(first.slots)) + '</span></div></div>';
        }
      } else {
        html += '<h2 class="today__title">الجدول خلص</h2>' +
          '<p class="today__meta">الترم التاني يبدأ ' + esc('23 يناير') + ' — بالتوفيق.</p>';
      }
      box.innerHTML = html;
      return;
    }

    var examKnown = day.exam && !day.exam.no_exam;
    if (day.status === 'امتحان' || (examKnown && day.status !== 'حصة')) {
      html += '<h2 class="today__title">' + (day.exam && day.exam.is_maths_exam ? 'النهاردة امتحان رياضيات' : 'النهاردة امتحان') + '</h2>';
      html += '<p class="today__meta">' + esc(day.exam && day.exam.subjects_published ? 'المواد: ' + subjectsText(day.exam) : 'المواد لسه مش معلنة') + '</p>';
    } else if (day.status === 'خلص امتحان' || day.grade_finished) {
      html += '<h2 class="today__title">مفيش حصة النهاردة</h2>' +
        '<p class="today__meta">' + esc(state.grade) + ' خلصت امتحاناتها' + (day.holiday_name ? ' · ' + esc(day.holiday_name) : '') + '</p>';
    } else if (day.is_holiday) {
      html += '<h2 class="today__title">النهاردة إجازة</h2>' +
        '<p class="today__meta">' + esc(day.holiday_name || 'إجازة') + '</p>';
    } else if (slots.length) {
      html += '<h2 class="today__title">عندك حصة النهاردة ' + hoursHTML(slots) + '</h2>' +
        '<p class="today__meta">' + esc(slots.map(function (s) { return s.group; }).join(' · ')) + '</p>';
    } else {
      html += '<h2 class="today__title">مفيش حصة النهاردة</h2>' +
        '<p class="today__meta">' + esc(state.grade) + (state.group ? ' · ' + esc(state.group) : '') + '</p>';
    }

    if (day.status === 'حصة' && examKnown) {
      html += '<p class="today__meta">وفي نفس اليوم امتحان: ' + esc(subjectsText(day.exam)) + '</p>';
    }

    var liveSlots = slots.filter(function (s) { return !(s.type !== 'حصة' && s.moved_to); });
    if (liveSlots.length) {
      var les = lessonFor(day.date, liveSlots[0]) || {};
      var from = les.from_page, to = les.to_page, ans = les.answers_url;
      html += '<div class="today__box">';
      var pagesRow;
      if (from && to) pagesRow = '<span>من صفحة ' + esc(from) + ' لصفحة ' + esc(to) + '</span>';
      else if (les.note) pagesRow = '<span>' + esc(les.note) + '</span>';
      else pagesRow = '<span>من صفحة … لصفحة …</span><span class="ph">هيتحدد قريب</span>';
      html += '<div class="today__row">' + pagesRow + '</div>';
      html += '<div class="today__row"><span>أجوبة النهاردة</span>' +
        (ans ? '<a class="today__link" href="' + esc(ans) + '" target="_blank" rel="noopener">افتح</a>' : '<span class="ph">لسه</span>') +
        '</div>';
      html += '</div>';
    }

    var tomorrow = nextDayWithSlots(day.date);
    if (tomorrow && tomorrow.date !== day.date) {
      html += '<p class="today__meta today__next">أقرب حصة جاية: ' + esc(shortDate(tomorrow.date_ar)) + ' ' +
        hoursHTML(slotsFor(tomorrow.slots)) + '</p>';
    }

    box.innerHTML = html;
  }

  /* ---------- امتحاناتك ---------- */
  function renderExams() {
    var card = $('examsCard');
    var days = daysOfGrade();
    var rows = [];
    days.forEach(function (d, i) {
      if (!d.exam || d.exam.no_exam) return;
      var pub = !!d.exam.subjects_published;
      var last = rows[rows.length - 1];
      if (!pub && last && !last.published && last.endIdx === i - 1) {
        last.endIdx = i;
        last.endDay = d;
      } else {
        rows.push({ startIdx: i, endIdx: i, startDay: d, endDay: d, published: pub, day: d });
      }
    });
    if (!rows.length) { card.hidden = true; return; }
    card.hidden = false;

    var items = rows.map(function (r) {
      var oneDay = r.startDay === r.endDay;
      var dateTxt = oneDay ? shortDate(r.startDay.date_ar)
        : 'من ' + shortDate(r.startDay.date_ar) + ' إلى ' + shortDate(r.endDay.date_ar);
      var subj = r.published ? subjectsText(r.day.exam) : 'المواد لسه مش معلنة';
      var cls = r.day.exam.is_maths_exam ? ' class="is-maths"' : '';
      return '<li' + cls + '><b>' + esc(dateTxt) + '</b><span>' + esc(subj) + '</span></li>';
    }).join('');

    var g = grade();
    function dayLabel(iso) {
      var hit = days.filter(function (d) { return d.date === iso; })[0];
      return hit ? shortDate(hit.date_ar).replace(hit.weekday_ar + ' ', '') : iso;
    }
    var note = 'امتحانات ' + esc(state.grade) + ' من ' + esc(dayLabel(g.exam_from)) + ' إلى ' + esc(dayLabel(g.exam_end_date)) +
      '. المواد اللي لسه مش معلنة هنحدّثها هنا أول ما المديرية تنزّلها.';
    card.innerHTML = '<h2>امتحاناتك</h2><ul>' + items + '</ul><p class="note">' + note + '</p>';
  }

  /* ---------- دليل الألوان ---------- */
  function renderLegend() {
    var items = [
      ['#e5f4f0', 'حصة'],
      ['#eee9fd', 'امتحان'],
      ['#fdf2df', 'إجازة'],
      ['#f1f2f4', 'خلص امتحان'],
      ['#fffdf6', 'حصة منقولة']
    ];
    $('legend').innerHTML = items.map(function (i) {
      return '<span><i style="background:' + i[0] + ';border:1px solid rgba(0,0,0,.12)"></i>' + i[1] + '</span>';
    }).join('');
  }

  /* ---------- الخط الزمني ---------- */
  function slotHTML(s) {
    var moved = s.type !== 'حصة';
    var note = '';
    if (moved && s.moved_from) {
      note = 'منقولة من ' + esc(shortDate(s.moved_from.date_ar)) + ' · <bdi>' + esc(s.moved_from.hour) + '</bdi>';
    }
    if (moved && s.moved_to) {
      note = 'اتنقلت ليوم ' + esc(shortDate(s.moved_to.date_ar)) + ' · <bdi>' + esc(s.moved_to.hour) + '</bdi>';
    }
    return '<span class="slot' + (moved ? ' slot--moved' : '') + '">' +
      '<bdi class="slot__hour">' + esc(s.hour) + '</bdi>' +
      (state.group ? '' : '<span class="slot__sep">·</span><span class="slot__group">' + esc(s.group) + '</span>') +
      (note ? '<span class="slot__note">' + note + '</span>' : '') +
      '</span>';
  }

  var TODAY = (function () {
    var m = /[?&]today=(\d{4}-\d{2}-\d{2})/.exec(location.search || '');
    return m ? m[1] : cairoTodayISO();
  })();

  function dayHTML(d) {
    var slots = slotsFor(d.slots);
    var body = '';
    var cls = 'day';
    if (d.date === TODAY) cls += ' day--today';

    if (d.status === 'امتحان') {
      cls += ' day--exam';
      body += '<span class="badge ' + (d.exam && d.exam.is_maths_exam ? 'badge--maths' : 'badge--exam') + '">' +
        (d.exam && d.exam.is_maths_exam ? 'امتحان رياضيات' : 'امتحان') + '</span>';
      body += '<span class="exam-line">' + esc(d.exam && d.exam.subjects_published ? subjectsText(d.exam) : 'المواد لسه مش معلنة') + '</span>';
    } else if (d.grade_finished || d.status === 'خلص امتحان') {
      cls += ' day--done';
      body += '<span class="badge badge--done">خلص امتحان</span>';
      if (d.holiday_name) {
        body += '<span class="muted">' + esc(d.holiday_name) +
          (d.holiday_name === 'الجمعة' ? '' : ' · إجازة') + '</span>';
      }
    } else if (d.is_holiday) {
      cls += ' day--holiday';
      body += '<span class="badge badge--holiday">إجازة</span>';
      if (d.holiday_name) body += '<span class="muted">' + esc(d.holiday_name) + '</span>';
    } else if (slots.length) {
      body += '<span class="badge badge--class">حصة</span>';
    } else {
      body += '<span class="muted">مفيش حصة</span>';
    }

    if (slots.length && d.status !== 'خلص امتحان' && !d.grade_finished) {
      body += slots.map(slotHTML).join('');
    }
    if (d.exam && !d.exam.no_exam && d.status !== 'امتحان') {
      body += '<span class="exam-line">امتحان: ' + esc(d.exam.subjects_published ? subjectsText(d.exam) : 'المواد لسه مش معلنة') + '</span>';
    }

    return '<div class="' + cls + '"><div class="day__date"><span class="day__wd">' + esc(d.weekday_ar) +
      '</span><span class="day__num">' + esc(shortDate(d.date_ar).replace(d.weekday_ar + ' ', '')) +
      (d.date === TODAY ? ' · النهاردة' : '') + '</span></div>' +
      '<div class="day__body">' + body + '</div></div>';
  }

  function renderTimeline() {
    var days = daysOfGrade();
    var weeks = [];
    var map = {};
    days.forEach(function (d) {
      var w = weekStartISO(d.date);
      if (!map[w]) { map[w] = []; weeks.push(w); }
      map[w].push(d);
    });

    var html = weeks.map(function (w) {
      var list = map[w];
      var first = list[0], last = list[list.length - 1];
      var count = list.reduce(function (n, d) { return n + slotsFor(d.slots).length; }, 0);
      var head = '<div class="week__head"><span class="week__title">' +
        esc(shortDate(first.date_ar)) + ' — ' + esc(shortDate(last.date_ar)) + '</span>' +
        '<span class="week__count">' + esc(pluralSlots(count)) + '</span></div>';
      return '<section class="week">' + head + '<div class="days">' + list.map(dayHTML).join('') + '</div></section>';
    }).join('');

    $('timeline').innerHTML = html;
  }

  /* ---------- render ---------- */
  function render() {
    document.body.classList.toggle('has-grade', !!state.grade);
    if (!state.grade) {
      $('picker').hidden = false;
      $('app').hidden = true;
      return;
    }
    $('picker').hidden = true;
    $('app').hidden = false;
    renderTopbar();
    renderGroupChips();
    renderToday();
    renderExams();
    renderLegend();
    renderTimeline();
  }

  function boot() {
    renderPicker();
    var m = /[?&]g=(\d+)/.exec(location.search || '');
    if (m) {
      var idx = parseInt(m[1], 10) - 1;
      if (T.grades[idx]) { state.grade = T.grades[idx].name; state.group = null; }
    }
    try {
      if (state.grade) return render();
      var g = localStorage.getItem(KEY_G);
      var gr = localStorage.getItem(KEY_GR);
      if (g && T.grades.some(function (x) { return x.name === g; })) { state.grade = g; state.group = gr || null; }
    } catch (e) {}
    render();
  }

  boot();
})();
