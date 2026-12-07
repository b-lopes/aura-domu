import test from 'node:test';
import assert from 'node:assert/strict';
import {loadCard} from './harness.mjs';

const cal = {entity:'calendar.home', name:'Home', color:'#5b8def'};
const work = {entity:'calendar.work', name:'Work'};

// karta z miesiącem grudzień 2026 i wczytanymi wydarzeniami, bez zapytań do HA
const monthCard = (AuraDomu, events, config = {}) => {
  const card = new AuraDomu();
  card.config = config;
  card._hass = {config:{time_zone:'America/Sao_Paulo'}, states:{}};
  card.calIds = () => [cal, work];
  card.calMonthKey = '2026-12';
  card.calMonths = {'2026-12':{key:'calendar.home,calendar.work|2026-12', events, failed:0, total:2, at:Date.now()}};
  card.queue = () => {};
  card.row = () => null;
  return card;
};

test('month grid covers whole weeks and follows the week start', () => {
  const {AuraDomu} = loadCard();
  const card = monthCard(AuraDomu, [], {calendar:{week_start:'monday'}});
  const monday = card.calGrid('2026-12');
  // 1 grudnia 2026 to wtorek: tydzień od poniedziałku 30 listopada
  assert.equal(monday[0], '2026-11-30');
  assert.equal(monday.length % 7, 0);
  assert.ok(monday.includes('2026-12-31'));
  assert.equal(monday.at(-1), '2027-01-03');

  card.config = {calendar:{week_start:'sunday'}};
  const sunday = card.calGrid('2026-12');
  assert.equal(sunday[0], '2026-11-29');
  assert.equal(sunday.at(-1), '2027-01-02');

  // luty 2027 zaczyna się w poniedziałek: dokładnie 4 tygodnie
  card.config = {calendar:{week_start:'monday'}};
  assert.deepEqual([card.calGrid('2027-02')[0], card.calGrid('2027-02').length], ['2027-02-01', 28]);
});

test('month view spreads multi-day all-day events, timed events only on their start day', () => {
  const {AuraDomu} = loadCard();
  const events = [
    {summary:'Trip', start:{date:'2026-12-10'}, end:{date:'2026-12-13'}, cal, ci:0},
    {summary:'Dinner', start:{dateTime:'2026-12-11T20:00:00-03:00'}, end:{dateTime:'2026-12-11T22:00:00-03:00'}, cal:work, ci:1},
    {summary:'Night shift', start:{dateTime:'2026-12-14T22:00:00-03:00'}, end:{dateTime:'2026-12-15T06:00:00-03:00'}, cal:work, ci:1},
    {summary:'Ends at midnight', start:{dateTime:'2026-12-16T20:00:00-03:00'}, end:{dateTime:'2026-12-17T00:00:00-03:00'}, cal, ci:0},
  ];
  const days = monthCard(AuraDomu, events).calMonthDays('2026-12');
  const titles = k => Array.from(days.get(k) || [], e=>e.summary);
  // koniec całodniowego wydarzenia jest wyłączny
  assert.deepEqual(titles('2026-12-10'), ['Trip']);
  assert.deepEqual(titles('2026-12-11'), ['Trip','Dinner']);
  assert.deepEqual(titles('2026-12-12'), ['Trip']);
  assert.deepEqual(titles('2026-12-13'), []);
  // wydarzenie z godziną tylko w dniu startu, także gdy kończy się po północy
  assert.deepEqual(titles('2026-12-14'), ['Night shift']);
  assert.deepEqual(titles('2026-12-15'), []);
  assert.deepEqual(titles('2026-12-16'), ['Ends at midnight']);
  assert.deepEqual(titles('2026-12-17'), []);
});

test('month view renders the grid, the overflow and the selected day', () => {
  const {AuraDomu} = loadCard();
  const many = Array.from({length:5},(_,i)=>({summary:`Meeting ${i + 1}`, start:{dateTime:`2026-12-21T${String(9 + i).padStart(2,'0')}:00:00-03:00`}, end:{dateTime:`2026-12-21T${String(10 + i).padStart(2,'0')}:00:00-03:00`}, cal:work, ci:1}));
  const card = monthCard(AuraDomu, [{summary:'Holiday', start:{date:'2026-12-25'}, end:{date:'2026-12-26'}, cal, ci:0}, ...many], {calendar:{week_start:'monday'}});
  let html;
  card.setHTML = (_target, value) => { html = value; };
  card.calEventsSorted = () => [];
  card.calViewPref = 'month';
  card.calDaySel = '2026-12-21';
  card.renderCalendar();

  assert.equal((html.match(/class="cal-cell/g) || []).length, 35);
  assert.match(html, /data-act="cal-view" data-val="month" aria-pressed="true"/);
  assert.match(html, /data-act="cal-month" data-val="-1"/);
  assert.match(html, /grudzień 2026/i);
  // trzy wydarzenia w komórce, reszta jako „+2”
  assert.match(html, /\+2 więcej/);
  assert.match(html, /style="--c:#5b8def">Holiday</);
  // wybrany dzień: pełna lista pięciu spotkań pod siatką
  assert.match(html, /data-val="2026-12-21" aria-pressed="true"/);
  const day = html.slice(html.indexOf('class="cal-day top"'), html.indexOf('class="cal-month"'));
  assert.equal((day.match(/class="bin-row cal-row/g) || []).length, 5);
  assert.match(day, /Meeting 5/);

  card.calDaySel = '2026-12-22';
  card.renderCalendar();
  assert.match(html.slice(html.indexOf('class="cal-day top"'), html.indexOf('class="cal-month"')), /Brak wydarzeń tego dnia\./);
});

test('the view switch is remembered on this screen and month arrows move the grid', () => {
  const {AuraDomu} = loadCard();
  const card = monthCard(AuraDomu, []);
  let html;
  card.setHTML = (_target, value) => { html = value; };
  card.calEventsSorted = () => [];
  const press = (act, val) => card.click({target:{closest:sel => sel === 'button' ? {dataset:{act, val}} : null}});

  assert.equal(card.calView(), 'list');
  press('cal-view','month');
  assert.equal(card.calView(), 'month');
  assert.match(html, /class="cal-month"/);

  press('cal-month','1');
  assert.equal(card.calMonthKey, '2027-01');
  press('cal-month','-1');
  press('cal-month','-1');
  assert.equal(card.calMonthKey, '2026-11');
  press('cal-month','0');
  assert.equal(card.calMonth(), card.dayKey(Date.now()).slice(0,7));

  // nowa karta na tym samym ekranie pamięta widok miesiąca
  const again = new AuraDomu();
  again.config = {};
  assert.equal(again.calView(), 'month');
  press('cal-view','list');
  const third = new AuraDomu();
  third.config = {calendar:{view:'month'}};
  assert.equal(third.calView(), 'list');
});

test('calendar.view: month sets the default view', () => {
  const {AuraDomu} = loadCard();
  const card = new AuraDomu();
  card.config = {calendar:{view:'month'}};
  assert.equal(card.calView(), 'month');
  card.config = {calendar:{view:'nonsense'}};
  assert.equal(card.calView(), 'list');
});

test('calendars picked in Settings override the YAML list and are saved to the account', () => {
  const {AuraDomu} = loadCard();
  const card = new AuraDomu();
  const state = {state:'off', attributes:{}};
  card._hass = {config:{time_zone:'America/Sao_Paulo'}, states:{'calendar.home':state, 'calendar.work':state, 'calendar.nba':state, 'calendar.hidden':state}, entities:{'calendar.hidden':{hidden_by:'user'}}};
  card.queue = () => {};
  card.config = {calendar:{entities:[{entity:'calendar.home', name:'Home', color:'#123456'}, 'calendar.work']}};
  const ids = () => Array.from(card.findCalIds(), x=>x.entity);

  // bez wyboru: lista z YAML; wszystkie dostępne kalendarze są do wyboru (także ukryte w HA)
  assert.deepEqual(ids(), ['calendar.home','calendar.work']);
  assert.deepEqual(Array.from(card.calCandidates()), ['calendar.hidden','calendar.home','calendar.nba','calendar.work']);

  card.setPrefs(p=>{ p.calendars['calendar.work'] = false; p.calendars['calendar.nba'] = true; });
  assert.deepEqual(ids(), ['calendar.home','calendar.nba']);
  // nazwa i kolor z YAML zostają
  assert.equal(card.findCalIds()[0].color, '#123456');

  // niepoprawne wpisy są odrzucane
  card.setPrefs(p=>{ p.calendars['light.kitchen'] = true; p.calendars['calendar.home'] = 'yes'; });
  assert.equal(card.prefs().calendars['light.kitchen'], undefined);
  assert.deepEqual(ids(), ['calendar.home','calendar.nba']);

  // bez YAML: wszystkie widoczne kalendarze, ukryty w HA tylko po wybraniu
  card.config = {};
  card.setPrefs(p=>{ p.calendars = {}; });
  assert.deepEqual(ids(), ['calendar.home','calendar.nba','calendar.work']);
  card.setPrefs(p=>{ p.calendars['calendar.hidden'] = true; });
  assert.deepEqual(ids(), ['calendar.home','calendar.nba','calendar.work','calendar.hidden']);

  card.config = {calendar:false};
  assert.deepEqual(ids(), []);
  clearTimeout(card.prefsTimer);
});

test('multi-day events become one bar per week, split at the week edge', () => {
  const {AuraDomu} = loadCard();
  const events = [
    {summary:'Polito Off', start:{date:'2026-12-07'}, end:{date:'2026-12-10'}, cal, ci:0},
    {summary:'Holidays', start:{date:'2026-12-12'}, end:{date:'2026-12-16'}, cal:work, ci:1},
    {summary:'Lunch', start:{dateTime:'2026-12-08T12:00:00-03:00'}, end:{dateTime:'2026-12-08T13:00:00-03:00'}, cal, ci:0},
    {summary:'Night shift', start:{dateTime:'2026-12-22T22:00:00-03:00'}, end:{dateTime:'2026-12-23T06:00:00-03:00'}, cal:work, ci:1},
  ];
  const card = monthCard(AuraDomu, events, {calendar:{week_start:'monday'}});
  let html;
  card.setHTML = (_target, value) => { html = value; };
  card.calEventsSorted = () => [];
  card.calViewPref = 'month';
  card.renderCalendar();
  const spans = [...html.matchAll(/<span class="cal-span([^"]*)" style="grid-column:(\d+) \/ (\d+);grid-row:(\d+)[^"]*">([^<]*)</g)].map(m=>[m[5],m[2],m[3],m[1].trim()]);
  // poniedziałek–środa: jeden pasek przez trzy kolumny, z oboma końcami
  assert.deepEqual(spans[0], ['Polito Off','1','4','head tail']);
  // sobota–wtorek: koniec tygodnia ucina pasek, w kolejnym tygodniu ciąg dalszy bez początku
  assert.deepEqual(spans[1], ['Holidays','6','8','head']);
  assert.deepEqual(spans[2], ['Holidays','1','3','tail']);
  // wielodniowe nie powtarzają się jako etykiety w komórkach, zwykłe zostają
  assert.doesNotMatch(html, /class="cal-chip"[^>]*>Polito Off/);
  assert.match(html, /class="cal-chip"[^>]*>\d\d:\d\d Lunch/);
  assert.match(html, /class="cal-week" style="--lanes:1"/);
  // wydarzenie z godziną przez północ nie jest paskiem: etykieta w obu dniach
  assert.equal(spans.length, 3);
  assert.equal((html.match(/class="cal-chip"[^>]*>[^<]*Night shift/g) || []).length, 1);
});

test('home calendar card: off by default, shows next events, empty state', () => {
  const {AuraDomu} = loadCard();
  const card = monthCard(AuraDomu, []);
  card.cardPrefs = () => ({order:[], on:{}});
  assert.equal(card.homeCards().find(x=>x.key === 'calendar').on, false);
  card.cardPrefs = () => ({order:[], on:{calendar:true}});
  assert.equal(card.homeCards().find(x=>x.key === 'calendar').on, true);
  card.dayDiff = () => 0;
  card.hideCalendarDetails = () => false;
  const now = Date.now();
  card.calEventsSorted = () => [
    {summary:'Old', t:now - 7200e3, te:now - 3600e3, k:'2026-12-07'},
    {summary:'Dentist', t:now + 1800e3, te:now + 3600e3, k:'2026-12-07', cal:'calendar.home'},
    {summary:'Game', t:now + 7200e3, te:now + 9000e3, k:'2026-12-07', cal:'calendar.work'},
  ];
  const html = card.calHomeCard();
  assert.match(html, /data-card="calendar"/);
  assert.match(html, /Dentist/);
  assert.match(html, /Game/);
  assert.doesNotMatch(html, /Old/);
  // całodniowe nie zajmuje góry, gdy jest wydarzenie z godziną
  card.calEventsSorted = () => [
    {summary:'Day off', allDay:true, t:now - 3600e3, te:now + 86400e3, k:'2026-12-07'},
    {summary:'Dentist', t:now + 1800e3, te:now + 3600e3, k:'2026-12-07'},
  ];
  assert.match(card.calHomeCard(), /cal-next">Dentist</);
  card.calEventsSorted = () => [{summary:'Day off', allDay:true, t:now - 3600e3, te:now + 86400e3, k:'2026-12-07'}];
  assert.match(card.calHomeCard(), /cal-next">Day off</);
  card.calEventsSorted = () => [];
  assert.match(card.calHomeCard(), /No upcoming events|Brak kolejnych/);
});

test('month view puts the selected day above the grid; page titles can be hidden', () => {
  const {AuraDomu} = loadCard();
  const card = monthCard(AuraDomu, []);
  const html = card.calMonthHTML(false,'<div class="cal-bar"></div>');
  assert.ok(html.indexOf('cal-day top') < html.indexOf('cal-bar'));
  assert.ok(html.indexOf('cal-bar') < html.indexOf('cal-month'));
  assert.equal(card.titlesMode(), 'shown');
  card.config = {page_titles:false};
  assert.equal(card.titlesMode(), 'hidden');
});
