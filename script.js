// script.js
// Event Scheduler with drag, conflict detection, working hours, and suggestion
(() => {
    // Utilities
    const q = sel => document.querySelector(sel);
    const T_FMT = t => t.toString().padStart(2, '0');
  
    function parseTimeStr(s) {
      // expects "HH:MM"
      const [h,m] = s.split(':').map(x => parseInt(x,10));
      return h*60 + m;
    }
    function minutesToHHMM(min) {
      min = Math.max(0, Math.min(24*60 - 1, Math.round(min)));
      const h = Math.floor(min/60), m = min % 60;
      return `${T_FMT(h)}:${T_FMT(m)}`;
    }
  
    // Overlap: touching (end == start) is NOT overlap
    function overlaps(a, b) {
      return a.start < b.end && b.start < a.end;
    }
  
    // App state
    let workStart = parseTimeStr('08:00'), workEnd = parseTimeStr('18:00');
    let events = [
      // default sample events
      {id:1, title:"Meeting A", start: parseTimeStr("09:00"), end: parseTimeStr("10:30")},
      {id:2, title:"Workshop B", start: parseTimeStr("10:00"), end: parseTimeStr("11:30")},
      {id:3, title:"Lunch Break", start: parseTimeStr("12:00"), end: parseTimeStr("13:00")},
      {id:4, title:"Presentation C", start: parseTimeStr("10:30"), end: parseTimeStr("12:00")},
    ];
    let selectedEventId = null;
    let latestSuggestion = null;
  
    // DOM refs
    const timeline = q('#timeline');
    const workStartInput = q('#work-start');
    const workEndInput = q('#work-end');
    const applyHoursBtn = q('#apply-hours');
    const addForm = q('#add-event-form');
    const evTitle = q('#ev-title');
    const evStart = q('#ev-start');
    const evEnd = q('#ev-end');
    const selectedInfo = q('#selected-info');
    const suggestionBtn = q('#suggest-alternative');
    const applySuggestionBtn = q('#apply-suggestion');
    const suggestionResult = q('#suggestion-result');
    const suggestionsDiv = q('#suggestions');
    const eventList = q('#event-list');
  
    // timeline sizing
    function timelineWidth() {
      return Math.max(720, timeline.clientWidth);
    }
    function minuteToX(min) {
      const ws = workStart, we = workEnd;
      const w = timelineWidth() - 20;
      return 10 + (min - ws) / (we - ws) * w;
    }
    function xToMinute(x) {
      const ws = workStart, we = workEnd;
      const w = timelineWidth() - 20;
      const frac = Math.max(0, Math.min(1, (x - 10) / w));
      return Math.round(ws + frac * (we - ws));
    }
  
    // Sorting
    function sortEvents(arr) {
      return arr.slice().sort((a,b) => a.start - b.start || a.end - b.end);
    }
  
    // Detect conflicts, returns set of ids that conflict
    function detectConflicts() {
      const conflictIds = new Set();
      const s = sortEvents(events);
      for (let i=0;i<s.length;i++){
        for (let j=i+1;j<s.length;j++){
          if (overlaps(s[i], s[j])) {
            conflictIds.add(s[i].id); conflictIds.add(s[j].id);
          } else {
            // because sorted by start, if s[i] doesn't overlap s[j], it won't overlap later ones that start later than s[i].end
            if (s[j].start >= s[i].end) break;
          }
        }
      }
      return conflictIds;
    }
  
    // Find free slots within working hours given a list of existing events (busy), returns array of [start,end] in minutes
    function findFreeSlots(busyEvents) {
      const ws = workStart, we = workEnd;
      const busy = sortEvents(busyEvents)
        .map(e => [Math.max(e.start, ws), Math.min(e.end, we)])
        .filter(([s,e]) => s < e);
  
      const merged = [];
      for (const [s,e] of busy) {
        if (!merged.length || s > merged[merged.length-1][1]) merged.push([s,e]);
        else merged[merged.length-1][1] = Math.max(merged[merged.length-1][1], e);
      }
      const free = [];
      let cur = ws;
      for (const [s,e] of merged) {
        if (cur < s) free.push([cur, s]);
        cur = Math.max(cur, e);
      }
      if (cur < we) free.push([cur, we]);
      return free;
    }
  
    // Suggest earliest slot for given event id (search in working hours and not overlapping other events).
    // Returns {start, end} in minutes or null.
    function suggestAlternativeFor(eventId) {
      const ev = events.find(x => x.id === eventId);
      if (!ev) return null;
      const dur = ev.end - ev.start;
      // consider other events as busy
      const others = events.filter(x => x.id !== eventId);
      const free = findFreeSlots(others);
      // pick earliest free that fits
      for (const [s,e] of free) {
        if (e - s >= dur) return {start: s, end: s + dur};
      }
      return null;
    }
  
    // Render timeline
    function renderTimeline() {
      timeline.innerHTML = '';
      const ws = workStart, we = workEnd;
      // hour lines
      const startH = Math.floor(ws / 60), endH = Math.ceil(we / 60);
      for (let h = startH; h <= endH; h++) {
        const minute = h * 60;
        if (minute < ws || minute > we) continue;
        const x = minuteToX(minute);
        const line = document.createElement('div');
        line.className = 'hourline';
        line.style.left = x + 'px';
        timeline.appendChild(line);
        const lab = document.createElement('div');
        lab.className = 'hourlabel';
        lab.style.left = (x + 4) + 'px';
        lab.textContent = (h < 10 ? '0' : '') + h + ':00';
        timeline.appendChild(lab);
      }
  
      const conflictIds = detectConflicts();
      // draw events
      for (const ev of sortEvents(events)) {
        const el = document.createElement('div');
        el.className = 'event-block ' + (conflictIds.has(ev.id) ? 'conflict' : 'ok');
        el.dataset.id = ev.id;
        const left = minuteToX(ev.start);
        const right = minuteToX(ev.end);
        el.style.left = left + 'px';
        el.style.width = Math.max(24, right - left) + 'px';
        const title = document.createElement('div'); title.className = 'title'; title.textContent = ev.title;
        const time = document.createElement('div'); time.className = 'time'; time.textContent = `${minutesToHHMM(ev.start)} - ${minutesToHHMM(ev.end)}`;
        el.appendChild(title); el.appendChild(time);
        // interactions: click to select, drag to move
        el.addEventListener('mousedown', startDrag);
        el.addEventListener('click', (e) => { e.stopPropagation(); selectEvent(ev.id); });
        timeline.appendChild(el);
      }
  
      // update event list
      renderEventList();
    }
  
    // Render event list
    function renderEventList() {
      eventList.innerHTML = '';
      for (const ev of sortEvents(events)) {
        const li = document.createElement('li');
        li.textContent = `${ev.title} — ${minutesToHHMM(ev.start)} to ${minutesToHHMM(ev.end)}`;
        li.dataset.id = ev.id;
        li.addEventListener('click', () => selectEvent(ev.id));
        eventList.appendChild(li);
      }
    }
  
    // Selection display
    function selectEvent(id) {
      selectedEventId = id;
      const ev = events.find(x => x.id === id);
      if (!ev) { selectedInfo.innerHTML = '<p>No event selected.</p>'; suggestionsDiv.style.display='none'; return; }
      selectedInfo.innerHTML = `<p><strong>${ev.title}</strong></p>
        <p>Start: <strong>${minutesToHHMM(ev.start)}</strong></p>
        <p>End: <strong>${minutesToHHMM(ev.end)}</strong></p>
        <p>Duration: <strong>${ev.end - ev.start} minutes</strong></p>`;
      suggestionsDiv.style.display = 'block';
      suggestionResult.textContent = '';
      applySuggestionBtn.disabled = true;
      latestSuggestion = null;
    }
  
    // Dragging logic
    let dragState = null;
    function startDrag(e) {
      e.preventDefault();
      e.stopPropagation();
      const target = e.currentTarget;
      const id = parseInt(target.dataset.id, 10);
      const ev = events.find(x => x.id === id);
      if (!ev) return;
      dragState = {
        id, startEvMinute: ev.start, mouseX: e.clientX, startLeftPx: parseFloat(target.style.left)
      };
      document.addEventListener('mousemove', onDrag);
      document.addEventListener('mouseup', endDrag);
      // visual cue
      target.style.cursor = 'grabbing';
    }
    function onDrag(e) {
      if (!dragState) return;
      const dx = e.clientX - dragState.mouseX;
      const leftPx = dragState.startLeftPx + dx;
      // convert px to minute
      const tentativeMin = xToMinute(leftPx);
      // snap to 5-min
      const snapped = Math.round(tentativeMin / 5) * 5;
      // clamp within work hours
      const ev = events.find(x => x.id === dragState.id);
      const dur = ev.end - ev.start;
      let newStart = Math.max(workStart, Math.min(workEnd - dur, snapped));
      ev.start = newStart; ev.end = newStart + dur;
      renderTimeline();
    }
    function endDrag(e) {
      if (!dragState) return;
      const el = document.querySelector(`.event-block[data-id="${dragState.id}"]`);
      if (el) el.style.cursor = 'grab';
      dragState = null;
      document.removeEventListener('mousemove', onDrag);
      document.removeEventListener('mouseup', endDrag);
      // after drop, auto-select dropped event
      selectEvent(parseInt(el.dataset.id,10));
      renderTimeline();
    }
  
    // Suggestion UI handlers
    suggestionBtn.addEventListener('click', () => {
      if (!selectedEventId) return;
      const suggestion = suggestAlternativeFor(selectedEventId);
      latestSuggestion = suggestion;
      if (!suggestion) {
        suggestionResult.textContent = 'No available slot within working hours that fits this event.';
        applySuggestionBtn.disabled = true;
      } else {
        suggestionResult.innerHTML = `Suggested: <strong>${minutesToHHMM(suggestion.start)} — ${minutesToHHMM(suggestion.end)}</strong>`;
        applySuggestionBtn.disabled = false;
      }
    });
    applySuggestionBtn.addEventListener('click', () => {
      if (!selectedEventId || !latestSuggestion) return;
      const ev = events.find(x => x.id === selectedEventId);
      ev.start = latestSuggestion.start;
      ev.end = latestSuggestion.end;
      latestSuggestion = null;
      applySuggestionBtn.disabled = true;
      suggestionResult.textContent = 'Applied.';
      renderTimeline();
      selectEvent(ev.id);
    });
  
    // Add event form
    addForm.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const title = evTitle.value.trim();
      const start = evStart.value;
      const end = evEnd.value;
      if (!title || !start || !end) return alert('Fill fields');
      const s = parseTimeStr(start), e = parseTimeStr(end);
      if (e <= s) return alert('End time must be after start time.');
      // clamp times to working day? allow but suggestions will respect working hours
      const id = Math.max(0, ...events.map(x => x.id)) + 1;
      events.push({id, title, start: s, end: e});
      evTitle.value=''; evStart.value=''; evEnd.value='';
      renderTimeline();
    });
  
    // apply working hours
    applyHoursBtn.addEventListener('click', () => {
      const s = parseTimeStr(workStartInput.value), e = parseTimeStr(workEndInput.value);
      if (e <= s) return alert('Work end must be after work start.');
      workStart = s; workEnd = e;
      // if an event falls outside, keep it but timeline will scale; suggestion algorithm uses work hours
      renderTimeline();
    });
  
    // click empty timeline to deselect
    timeline.addEventListener('click', () => {
      selectedEventId = null;
      selectedInfo.innerHTML = '<p>No event selected. Click an event block.</p>';
      suggestionsDiv.style.display = 'none';
    });
  
    // initial render & responsiveness
    function init() {
      // populate time inputs
      workStartInput.value = minutesToHHMM(workStart);
      workEndInput.value = minutesToHHMM(workEnd);
  
      // prefill add-event time inputs with sample
      evStart.value = '08:30'; evEnd.value = '09:00';
  
      window.addEventListener('resize', () => {
        renderTimeline();
      });
      renderTimeline();
    }
  
    init();
  })();
  