(function () {
  var T = window.TIMETABLE;
  var L = window.LESSONS || {};

  var state = { grade: null, group: null, step: 'grade' };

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
  function dayMonth(dateAr) {
    var t = shortDate(dateAr).split(' ');
    return t.slice(1).join(' ');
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
  function lessonOf(date, group) {
    return L[date + '|' + state.grade + '|' + group] || null;
  }

  function hourNum(h) {
    var m = /^(\d+)/.exec(String(h || ''));
    return m ? parseInt(m[1], 10) : 99;
  }

  /* لو المجموعة ليها أكتر من ميعاد في نفس اليوم (بلوك متواصل) نعرض من أول لآخر ميعاد */
  function hourText(hours) {
    var hs = hours.slice().sort(function (a, b) { return hourNum(a) - hourNum(b); });
    if (hs.length === 1) return hs[0];
    var contiguous = true;
    for (var i = 1; i < hs.length; i++) {
      if (hourNum(hs[i]) !== hourNum(hs[i - 1]) + 1) { contiguous = false; break; }
    }
    return contiguous ? hs[0] + '–' + hs[hs.length - 1] : hs.join(' و');
  }

  /* وقت الحصة: من كام لكام بالساعة (كل المواعيد مسائية) */
  function hourRange(h) {
    var parts = String(h || '').split('–');
    var start = hour24(parts[0]);
    var end = parts.length > 1 ? hour24(parts[parts.length - 1]) : (start == null ? null : start + 1);
    return { start: start, end: end };
  }
  function hour24(h) {
    var m = /^(\d+)/.exec(String(h || ''));
    if (!m) return null;
    var n = parseInt(m[1], 10);
    if (/م/.test(String(h)) && n < 12) n += 12;
    return n;
  }
  /* الساعة دلوقتي في القاهرة — أو من ?now=HH:MM للمحاكاة */
  function cairoNowMinutes() {
    var m = /[?&]now=(\d{1,2}):(\d{2})/.exec(location.search || '');
    if (m) return (+m[1]) * 60 + (+m[2]);
    try {
      var parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hour12: false
      }).formatToParts(new Date());
      var o = {};
      parts.forEach(function (p) { o[p.type] = p.value; });
      return (parseInt(o.hour, 10) % 24) * 60 + parseInt(o.minute, 10);
    } catch (e) {
      var d = new Date();
      return d.getHours() * 60 + d.getMinutes();
    }
  }
  /* الحصة عدّت خلاص؟ (اليوم اللي فات أو نفس اليوم بعد ما ميعادها يخلص) */
  function sessionPassed(s) {
    if (s.date < TODAY) return true;
    if (s.date > TODAY) return false;
    var r = hourRange(s.hour);
    if (r.start == null || r.end == null) return false;
    return cairoNowMinutes() >= r.end * 60;
  }

  /* حصص المجموعة بالترتيب + رقم كل حصة */
  function sessionsFor(group) {
    var out = [];
    daysOfGrade().forEach(function (d) {
      var hours = [];
      for (var i = 0; i < d.slots.length; i++) {
        var s = d.slots[i];
        if (s.group !== group) continue;
        if (s.type !== 'حصة' && s.moved_to) continue; // حصة اتنقلت من اليوم ده
        hours.push(s.hour);
      }
      if (hours.length) out.push({ date: d.date, date_ar: d.date_ar, hour: hourText(hours) });
    });
    out.forEach(function (s, i) { s.no = i + 1; });
    return out;
  }

  var WITH_LESSONS = false;

  function labelFor(session) {
    /* لو في صفحات محددة لليوم ده في lessons.js هي اللي تظهر، حتى لو من أول أيام المنهج */
    var les = lessonOf(session.date, state.group);
    if (les && les.note) return les.note;
    if (les && les.from_page && les.to_page) {
      return 'من صفحة ' + les.from_page + ' لصفحة ' + les.to_page;
    }
    if (!WITH_LESSONS) return '';
    if (session.no <= 3) {
      return session.no === 3 ? 'آخر حصة شرح' : 'شرح في المنهج';
    }
    return 'الصفحات لسه';
  }

  /* رجوع لقايمة الصفوف من أي مكان */
  function goToGrades() {
    state.step = 'grade';
    state.grade = null;
    state.group = null;
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ---------- اختيار السنة / المجموعة ---------- */
  function renderPicker() {
    var g = gradeObj();
    var pb = $('pickerBack');
    if (pb) {
      pb.hidden = !(state.step === 'group' && state.grade);
      pb.onclick = goToGrades;
    }
    if (!state.grade || state.step === 'group') {
      $('pickerQ').textContent = state.step === 'group' ? 'انت في مجموعة كام؟' : 'انت في سنة كام؟';
      $('pickerHint').textContent = state.step === 'group'
        ? 'اختار مجموعتك وهتشوف مواعيدك وصفحات كل حصة'
        : 'اختار صفك، وبعد كده مجموعتك';
      var items;
      if (state.step === 'group') {
        items = g.groups.map(function (name, i) {
          return { label: 'مجموعة ' + (i + 1), value: name };
        });
      } else {
        items = T.grades.map(function (x) { return { label: x.name, value: x.name }; });
      }
      $('pickerGrid').className = 'picker__grid' + (items.length === 3 ? ' is-3' : '');
      $('pickerGrid').innerHTML = items.map(function (it) {
        return '<button class="gbtn" type="button" data-v="' + esc(it.value) + '">' + esc(it.label) + '</button>';
      }).join('');
      $('pickerGrid').querySelectorAll('.gbtn').forEach(function (b) {
        b.addEventListener('click', function () {
          var v = b.getAttribute('data-v');
          if (state.step === 'group') {
            state.group = v;
            state.step = 'ready';
          } else {
            state.grade = v;
            var gr = gradeObj();
            if (gr.groups.length > 1) { state.step = 'group'; }
            else { state.group = gr.groups[0]; state.step = 'ready'; }
          }
          render();
        });
      });
      $('picker').hidden = false;
      $('app').hidden = true;
      document.body.classList.add('picking');
      return;
    }
    $('picker').hidden = true;
    $('app').hidden = false;
    document.body.classList.remove('picking');
  }

  /* ---------- بلوك النهاردة ---------- */
  /* سبب إن مفيش حصة النهاردة — من غير أي أسماء مواد */
  function noSessionReason(g, examDate) {
    var d = daysOfGrade().filter(function (x) { return x.date === TODAY; })[0];
    if (d && d.weekday_ar === 'الجمعة') return 'الجمعة إجازة';
    if (d && d.exam && !d.exam.is_maths_exam && !d.exam.no_exam) return 'النهاردة يوم امتحان';
    if (d && d.is_holiday) return 'إجازة';
    if (examDate && TODAY > examDate) return 'خلصت حصص المراجعة';
    return '';
  }

  /* أول حصة بعد النهاردة */
  function nextSessionOf(sessions) {
    for (var i = 0; i < sessions.length; i++) {
      if (sessions[i].date > TODAY) return sessions[i];
    }
    return null;
  }

  /* بلوك «الحصة الجاية» */
  function nextBlockHTML(sessions, examDate) {
    var total = sessions.length;
    var next = nextSessionOf(sessions);
    var lblTag = '<span class="today__nextLbl">الحصة الجاية</span>';

    if (next) {
      var what = labelFor(next);
      var lastBeforeExam = !!(examDate && examDate > next.date && !sessions.some(function (s) {
        return s.date > next.date && s.date < examDate;
      }));
      var html = '<div class="today__next">' +
        '<div class="today__nextTop">' + lblTag +
        '<span class="today__nextNo">الحصة ' + next.no + ' من ' + total + '</span></div>' +
        '<p class="today__nextDate">' + esc(shortDate(next.date_ar)) + ' · ' + esc(next.hour) + '</p>' +
        '<p class="today__nextWhat">' + esc(what || 'الصفحات لسه تتحط') + '</p>';
      if (lastBeforeExam) html += '<p class="today__nextNote">آخر حصة قبل امتحان الرياضيات</p>';
      return html + '</div>';
    }
    if (examDate && examDate > TODAY) {
      return '<div class="today__next">' +
        '<div class="today__nextTop"><span class="today__nextLbl">الجاي</span></div>' +
        '<p class="today__nextDate">امتحان الرياضيات · ' + esc(dayLabelOf(examDate)) + '</p>' +
        '<p class="today__nextWhat">بعد كده خلصت المراجعة</p></div>';
    }
    return '<div class="today__next">' +
      '<div class="today__nextTop"><span class="today__nextLbl">بعد كده</span></div>' +
      '<p class="today__nextDate">خلصت حصص المراجعة</p>' +
      '<p class="today__nextWhat">مفيش حصص جاية</p></div>';
  }

  function renderToday() {
    var g = gradeObj();
    var sessions = sessionsFor(state.group);
    var byDate = {};
    sessions.forEach(function (s) { byDate[s.date] = s; });

    var todaySession = byDate[TODAY];
    var examDate = g.maths_exam_date;
    var total = sessions.length;
    var html = '';

    html += '<div class="today__top"><span>الحصة النهاردة</span><span>' + esc(dayLabelOf(TODAY)) + '</span></div>';

    if (TODAY < T.meta.date_from) {
      html += '<p class="today__hour">' + esc(shortDate(daysOfGrade()[0].date_ar)) + '</p>';
      html += '<p class="today__main">الجدول يبدأ هنا</p>';
    } else if (TODAY > T.meta.date_to) {
      html += '<p class="today__main" style="margin-top:14px">خلصت حصص المراجعة</p>';
    } else if (examDate && TODAY === examDate) {
      html += '<p class="today__main" style="margin-top:14px">امتحان الرياضيات</p>';
      html += '<p class="today__sub">' + esc(dayLabelOf(TODAY)) + ' — بالتوفيق</p>';
    } else if (todaySession) {
      var passedNow = sessionPassed(todaySession);
      html += '<p class="today__hour">' + esc(todaySession.hour) + '</p>';
      var lbl = labelFor(todaySession);
      if (lbl) html += '<p class="today__main">' + esc(lbl) + '</p>';
      else html += '<p class="today__sub">الصفحات لسه تتحط</p>';
      html += '<p class="today__sub">' +
        (passedNow ? '<span class="today__passed">خلصت ✓</span> · ' : '') +
        'الحصة ' + todaySession.no + ' من ' + total + '</p>';
      var todayDay = daysOfGrade().filter(function (x) { return x.date === TODAY; })[0];
      if (todayDay && todayDay.exam && !todayDay.exam.is_maths_exam && !todayDay.exam.no_exam) {
        html += '<p class="today__sub">النهاردة كمان يوم امتحان</p>';
      }
    } else {
      html += '<p class="today__main" style="margin-top:14px">مفيش حصة النهاردة</p>';
      var why = noSessionReason(g, examDate);
      if (why) html += '<p class="today__sub">' + esc(why) + '</p>';
    }

    html += nextBlockHTML(sessions, examDate);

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
      el.innerHTML = '<span class="examline__main">امتحان الرياضيات: ' +
        esc(dayLabelOf(g.maths_exam_date)) + '</span>';
      el.hidden = false;
    } else {
      el.innerHTML = '<span class="examline__main">يوم امتحان الرياضيات لسه مش معلن</span>' +
        (WITH_LESSONS ? '' : '<span class="subline">صفحات الملزمة لسه مش معلنة</span>');
      el.hidden = false;
    }
  }

  /* ---------- قائمة الأيام ---------- */
  function renderDays() {
    var g = gradeObj();
    var sessions = sessionsFor(state.group);
    var examDate = g.maths_exam_date;

    var next = nextSessionOf(sessions);
    var nextDate = next ? next.date : '';
    var rows = sessions.map(function (s) {
      var lbl = labelFor(s);
      var kind = '';
      if (lbl.indexOf('من صفحة') === 0) kind = 'pages';
      else if (lbl === 'شرح في المنهج' || lbl === 'آخر حصة شرح') kind = 'lesson';
      else if (!lbl) kind = 'quiet';
      var isExam = !!(examDate && s.date === examDate);
      var isPast = sessionPassed(s);
      var isNext = s.date === nextDate;
      var cls = 'day' + (isExam ? ' is-exam' : '') + (kind ? ' day--' + kind : '') +
        (s.date === TODAY && !isPast ? ' is-today' : '') + (isPast ? ' is-past' : '') +
        (isNext ? ' is-next' : '');
      var tag = '';
      if (s.date === TODAY && isPast) tag = '<span class="day__tag day__tag--past">خلصت</span>';
      else if (s.date === TODAY) tag = '<span class="day__tag day__tag--now">النهاردة</span>';
      else if (isNext) tag = '<span class="day__tag day__tag--next">الجاية</span>';
      var tick = isPast ? '<span class="day__tick" aria-hidden="true">✓</span>' : '';
      return {
        date: s.date,
        isExam: isExam,
        html: '<li class="' + cls + '">' +
          '<span class="day__date">' + tick + esc(shortDate(s.date_ar)) + tag + '</span>' +
          '<span class="day__hour">' + esc(s.hour) + '</span>' +
          (lbl ? '<span class="day__what">' + esc(lbl) + '</span>' : '') + '</li>'
      };
    });

    if (examDate && !sessions.some(function (s) { return s.date === examDate; })) {
      var examPast = examDate < TODAY;
      rows.push({
        date: examDate,
        isExam: true,
        html: '<li class="day is-exam day--exam' + (examPast ? ' is-past' : '') + '">' +
          '<span class="day__date">' + (examPast ? '<span class="day__tick" aria-hidden="true">✓</span>' : '') + esc(dayLabelOf(examDate)) + '</span>' +
          '<span class="day__hour"></span>' +
          '<span class="day__what">امتحان رياضيات</span></li>'
      });
    }

    rows.sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    var html = rows.map(function (r, i) {
      return r.html.replace('<li class="', '<li style="--i:' + Math.min(i, 12) + '" class="');
    }).join('');
    html += '<li class="done">خلصت حصص المراجعة ✓</li>';
    $('daysList').innerHTML = html;
    revealRows();
    renderProgress(sessions);
  }

  /* تظهر الصفوف واحدة ورا التانية مع السكرول */
  function revealRows() {
    var rows = $('daysList').querySelectorAll('.day');
    if (!('IntersectionObserver' in window)) {
      for (var i = 0; i < rows.length; i++) rows[i].classList.add('is-in');
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); }
      });
    }, { rootMargin: '0px 0px -6% 0px', threshold: 0.12 });
    for (var j = 0; j < rows.length; j++) io.observe(rows[j]);
  }

  /* خط المراجعة */
  function renderProgress(sessions) {
    var el = $('progress');
    if (!el) return;
    var done = 0;
    sessions.forEach(function (s) { if (sessionPassed(s)) done++; });
    var total = sessions.length;
    if (!total) { el.innerHTML = ''; return; }
    var pct = Math.round((done / total) * 100);
    el.innerHTML = '<div class="progress__top"><span>خط المراجعة</span>' +
      '<b>' + done + ' من ' + total + ' حصة</b></div>' +
      '<div class="progress__track"><div class="progress__fill" id="progFill"></div></div>';
    var fill = $('progFill');
    if (fill) setTimeout(function () { fill.style.width = pct + '%'; }, 60);
  }

  function renderNotice() {
    var g = gradeObj();
    var from = shortDate(daysOfGrade()[0].date_ar);
    var txt;
    if (g.maths_exam_date) {
      txt = 'الجدول من ' + esc(from) + ' لحد امتحان الرياضيات' +
        '<span class="nowrap">&nbsp;·&nbsp;' + esc(dayLabelOf(g.maths_exam_date)) + '</span>';
    } else {
      txt = 'الجدول من ' + esc(from) + ' لحد آخر حصة مراجعة';
    }
    $('notice').innerHTML = txt;
  }

  function renderBar() {
    var g = gradeObj();
    var label = state.grade;
    if (g.groups.length > 1 && state.group) {
      var idx = g.groups.indexOf(state.group) + 1;
      label += ' · مجموعة ' + idx;
    }
    $('barWho').textContent = label;
    $('backBtn').onclick = goToGrades;
    var bb = $('backBottom');
    if (bb) bb.onclick = goToGrades;
  }

  function render() {
    WITH_LESSONS = state.grade ? hasLessons(state.grade) : false;
    if (state.grade) {
      for (var ai = 0; ai < T.grades.length; ai++) {
        if (T.grades[ai].name === state.grade) document.body.setAttribute('data-accent', String(ai + 1));
      }
    } else {
      document.body.removeAttribute('data-accent');
    }
    if (!state.grade || state.step !== 'ready') {
      renderPicker();
      return;
    }
    renderPicker();
    renderNotice();
    renderBar();
    renderToday();
    renderExamLine();
    renderDays();
  }

  /* اللينك الأساسي بيفتح على سؤال الصف دايمًا — من غير حفظ لآخر اختيار */
  try {
    localStorage.removeItem('mt.v8.sel');
    localStorage.removeItem('mt.v9.grade');
  } catch (e) {}

  var qg = /[?&]g=(\d+)/.exec(location.search || '');
  if (qg) {
    var gi = parseInt(qg[1], 10) - 1;
    if (T.grades[gi]) {
      state.grade = T.grades[gi].name;
      state.group = T.grades[gi].groups.length > 1 ? null : T.grades[gi].groups[0];
      state.step = state.group ? 'ready' : 'group';
    }
  }
  var qgr = /[?&]m=(\d+)/.exec(location.search || '');
  if (qgr && state.grade) {
    var gobj = gradeObj();
    var mi = parseInt(qgr[1], 10) - 1;
    if (gobj && gobj.groups[mi]) { state.group = gobj.groups[mi]; state.step = 'ready'; }
  }
  render();
})();
