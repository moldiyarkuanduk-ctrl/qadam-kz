import '@fontsource-variable/onest'
import './style.css'
import { createElement, LayoutGrid, Bookmark, MapPin, ChevronDown, UserRound, Sparkles, Search, SlidersHorizontal, Globe2, Trophy, CodeXml, MessagesSquare, Atom, Rocket, Palette, Microscope, HandHeart, Layers, Clock3, ArrowUpRight, ArrowDownUp, GraduationCap, X, Check, LocateFixed, CalendarDays, Wallet, Map } from 'lucide'
import snapshot from '../data/catalog.json'
import { validUpdate } from './updates.js'
let catalog=snapshot
import { DAY, instant, end, cities, matches, order, funding, formats } from './catalog.js'

const $=s=>document.querySelector(s)
const icon=(node,size=19)=>createElement(node,{width:size,height:size,'stroke-width':1.9,'aria-hidden':'true'}).outerHTML
const esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const topics={
  it:['IT и хакатоны',CodeXml], stem:['STEM',Atom], olympiad:['Олимпиады',Trophy],
  diplomacy:['Дебаты и MUN',MessagesSquare], science:['Наука',Microscope],
  business:['Бизнес',Rocket], creative:['Творчество',Palette], volunteer:['Волонтёрство',HandHeart]
}
const topicsHTML=(k)=>icon(topics[k][1],18)+topics[k][0]
const geoNames={smart:'Умная география', city:'Только мой город', kz:'Весь Казахстан', all:'Весь мир'}
const defaults=()=>({scope:'smart',home:'Шымкент',online:true})
function read(key, fallback) {
  try { return JSON.parse(localStorage.getItem('qadam:'+key))??fallback } catch { return fallback }
}
function save(key,value) {
  try {localStorage.setItem('qadam:'+key, JSON.stringify(value))} catch {notice('Хранилище браузера недоступно. Выбор сохранится до перезагрузки.')}
}
let profile=read('profile',null), geo=read('geo',defaults()), saved=new Set(read('saved',[]))
let personal=profile && read('personal',false), favorites=false, filters={}, sort='smart', query='', timeout
let events=catalog.events
const modal=$('dialog')
const id=e=>events.indexOf(e)
const numberWord=(n,one,two,many)=>n%100>=11&&n%100<=14 ? many : n%10===1?one:[2,3,4].includes(n%10)?two:many
const date=(s,time=false)=>new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'short',timeZone:'Asia/Almaty',...(time&&s.length>10?{hour:'2-digit',minute:'2-digit'}:{})}).format(instant(s)).replace('.', '')
const norm=s=>s.toLowerCase().replaceAll('ё','е').trim()
function notice(t) {
  clearTimeout(timeout)
  $('#toast').textContent=t
  $('#toast').classList.add('show')
  timeout=setTimeout(()=>$('#toast').classList.remove('show'),2400)
}
function navigation(){
  const count=events.filter(e=>saved.has(e.source_url)&&end(e)>Date.now()).length
  return `<button data-act="catalog" aria-pressed="${!favorites}">${icon(LayoutGrid,18)}Каталог</button><button data-act="saved" aria-pressed="${favorites}">${icon(Bookmark,18)}Избранное${count?`<sup>${count}</sup>`:''}</button>`
}
function render(){
  $('#app').innerHTML=`<header><div class="wrap bar">
    <button class="brand" data-act="catalog"><img width="37" height="37" alt="" src="./qadam.svg">Qadam</button>
    <nav>${navigation()}</nav><div class="tools">
    <button data-act="geo" class="location">${icon(MapPin,18)}${esc(geo.home)}${icon(ChevronDown,15)}</button>
    <button data-act="profile" class="profile" aria-label="Мой профиль">${icon(UserRound,19)}<span>${profile?'Мой профиль':'Профиль'}</span></button>
    </div></div></header>
    <main class="wrap">
    ${favorites?'':`<section class="hero"><h1>${personal?'Подборка для тебя':'Найди своё событие'}</h1>
      <p>${personal?'События по твоим интересам и возрасту':'Олимпиады, хакатоны и конкурсы для твоего портфолио'}</p>
      <div class="modes"><button data-act="all" aria-pressed="${!personal}">${icon(Layers,18)}Все события</button>
      <button data-act="mine" aria-pressed="${!!personal}">${icon(Sparkles,18)}Для меня</button></div>
    </section>`}
    <div class="controls">
      <label class="search">${icon(Search,21)}<input type="search" aria-label="Поиск событий" placeholder="Поиск по событиям и городам" value="${esc(query)}"></label>
      <button class="geo" data-act="geo">${icon(geo.scope==='smart'?LocateFixed:Map,20)}<span>${geoNames[geo.scope]}</span>${icon(ChevronDown,16)}</button>
      <button class="filters" data-act="filters">${icon(SlidersHorizontal,19)}<span>Фильтры</span>${filterCount()?`<sup>${filterCount()}</sup>`:''}</button>
    </div>
    <div class="topics" aria-label="Направления">${Object.keys({all:1,...topics}).map(k=>`<button data-topic="${k}" aria-pressed="${(filters.category||'all')===k}">${k==='all'?icon(LayoutGrid,17)+'Все':topicsHTML(k)}</button>`).join('')}</div>
    <div class="resultbar"><h2>${favorites?'Избранное':personal?'Тебе подходит':'Актуальные события'} <span id="count" aria-live="polite"></span></h2>
      <label class="sort">${icon(ArrowDownUp,16)}<span id="sortText"></span>${icon(ChevronDown,15)}
      <select aria-label="Сортировка" id="sort">${options({smart:'По релевантности',soon:'Сначала ближайшие',new:'Сначала новые'},sort)}</select></label>
    </div>
    <div id="active"></div><div id="grid"></div>
    <footer>Qadam · Казахстан <span>База обновлена ${date(catalog.updated_at,true)} · UTC+5</span></footer>
    </main>`
  $('.search input').oninput=e=>{query=e.target.value; results()}
  $('#sort').onchange=e=>{sort=e.target.value;results()}
  results()
}
function filterCount(){return ['age','grade','format','funding'].filter(k=>filters[k]).length}
function results(){
  const now=Date.now()
  const items=events.filter(e=>{
    if (favorites && !saved.has(e.source_url)) return false
    const place=geo
    if (!matches(e,filters,place,now,personal&&!favorites?profile:null)) return false
    const haystack=norm([e.title,e.city,e.country,e.source_name,e.portfolio_value_summary,formats[e.format],...e.category.map(k=>topics[k][0])].join(' '))
    return norm(query).split(/\s+/).every(word=>haystack.includes(word))
  })
  $('#count').textContent=items.length
  $('#sortText').textContent=$('#sort').selectedOptions[0].textContent
  const active=[filters.age&&filters.age+' лет',filters.grade&&filters.grade+' класс',formats[filters.format],funding[filters.funding],!geo.online&&'Без онлайн',geo.scope!=='smart'&&geoNames[geo.scope]].filter(Boolean)
  $('#active').innerHTML=(personal&&!favorites?`<button data-act="profile">${icon(UserRound,16)}Изменить профиль</button>`:'')+(active.length?`<button data-act="reset">${esc(active.join(' · '))} ${icon(X,16)}</button>`:'')
  $('#grid').innerHTML=items.length?order(items,sort,now).map(e=>card(e,now)).join(''):`<div class="empty">${icon(favorites?Bookmark:Search,34)}
  <h3>${favorites&&!saved.size?'Здесь будут избранные события':'Подходящих событий пока нет'}</h3>
  <p>${favorites&&!saved.size?'Нажми на закладку в карточке, чтобы вернуться к ней позже.':'Попробуй другое направление, убери фильтры или расширь географию.'}</p>
  <button class="primary" data-act="${favorites?'catalog':'expand'}">${favorites?'Открыть каталог':'Показать все события'}</button></div>`
}
function ages(e) {
  const g=e.grades
  if(g.length) return g.length===1?g[0]+' класс':(g.at(-1)-g[0]+1===g.length?g[0]+'–'+g.at(-1):g.join(', '))+' классы'
  if(e.age_min!=null || e.age_max!=null) return (e.age_min==null?'До '+e.age_max:e.age_max==null?'От '+e.age_min:e.age_min+'–'+e.age_max)+' лет'
  return e.eligibility_text || 'Любой возраст'
}
function countdown(e,now){
  const diff=end(e)-now, n=Math.floor(diff/DAY)
  if((e.deadline_iso||e.event_date_iso).length===10 && diff<DAY) return e.deadline_iso?'Дедлайн сегодня':'Старт сегодня'
  const value=diff<3600000?Math.ceil(diff/60000)+' мин':diff<DAY?Math.ceil(diff/3600000)+' ч':n+numberWord(n,' день',' дня',' дней')
  return (e.deadline_iso?'До дедлайна ':'До старта ')+value
}
const place=e=>e.format==='online'?'Онлайн':(e.city??'Город уточняется')+(e.country==='Казахстан'?'':', '+e.country)
function badge(k){return `<span class="badge ${k}">${topicsHTML(k)}</span>`}
function card(e,now){
  const mark=saved.has(e.source_url), urgent=end(e)-now<3*DAY
  const k=e.category.includes(filters.category)?filters.category:e.category[0]
  return `<article>
    <div class="cardtop">${badge(k)}
      <button data-save="${id(e)}" aria-label="${mark?'Убрать из избранного':'В избранное'}" aria-pressed="${mark}" class="bookmark">${icon(Bookmark,22)}</button></div>
    <h3><button data-detail="${id(e)}">${esc(e.title)}</button></h3>
    <div class="meta"><span>${icon(e.format==='online'?Globe2:MapPin,16)}${esc(place(e))}${e.format==='hybrid'?' · Гибрид':''}</span>
      <span>${icon(GraduationCap,18)}${esc(ages(e))}</span></div>
    <p>${esc(e.portfolio_value_summary)}</p>
    ${e.format!=='online'||e.country!=='Казахстан'||e.final_funding!=='unknown'?`<div class="fund">${icon(Wallet,15)}${e.final_funding==='unknown'?'Оплата финала не указана':funding[e.final_funding]}</div>`:''}
    ${e.starts_accepting && instant(e.starts_accepting)-DAY>=now?`<div class="fund">${icon(CalendarDays,15)}Приём с ${date(e.starts_accepting)}</div>`:''}
    <div class="bottom"><div class="time ${urgent?'urgent':''}">${icon(Clock3,16)}<b>${countdown(e,now)}</b><span>· ${date(e.deadline_iso||e.event_date_iso)}</span></div>
    <a href="${esc(e.source_url)}" target="_blank" rel="noopener noreferrer" aria-label="Источник — ${esc(e.source_name)}" title="${esc(e.source_name)}">${icon(ArrowUpRight,20)}</a></div>
  </article>`
}
function options(data,selected=''){
  return Object.entries(data).map(([k,label])=>`<option value="${esc(k)}" ${String(selected)===k?'selected':''}>${esc(label)}</option>`).join('')
}
function range(to,start=1) {return Object.fromEntries(Array.from({length:to-start+1},(_,i)=>[i+start,i+start]))}
function audienceInputs(value){
  return `<div class="fields"><label>Класс<select name="grade"><option value="">Не указан</option>${options(range(12),value.grade)}</select></label><label>Возраст<select name="age"><option value="">Не указан</option>${options(range(20,4),value.age)}</select></label></div>`
}
function openPanel(type,title,content,submit,extra=''){
  modal.innerHTML=`<form data-type="${type}"><div class="panelhead"><h2 id="dialog-title">${esc(title)}</h2><button type="button" data-act="close" aria-label="Закрыть">${icon(X,22)}</button></div>
    <div class="panelbody">${content}</div>
    <div class="panelbottom">${extra}${submit?`<button type="submit" class="primary">${submit}${icon(Check,18)}</button>`:''}</div></form>`
  modal.showModal()
  $('.panelbody').scrollTop=0
}
function openProfile(){
  openPanel('profile','Мои интересы',`<p>Выбери направления и укажи класс или возраст. Профиль хранится только в этом браузере.</p>
  <div class="choices">${Object.keys(topics).map(k=>`<label><input type="checkbox" name="interests" value="${k}" ${profile?.interests?.includes(k)?'checked':''}><span>${topicsHTML(k)}</span></label>`).join('')}</div>
  ${audienceInputs(profile||{})}<small>Если указан только класс или возраст, второе значение учитываем приблизительно. Сверь условия в карточке.</small>
  <p role="alert"></p>`,'Подобрать события',profile?'<button type="button" data-act="forget">Удалить профиль</button>':'')
}
function openGeo(){
  openPanel('geo','География событий',`<label>Мой город<select name="home">${options(Object.fromEntries(cities.map(c=>[c,c])),geo.home)}</select></label>
  <div class="geolist">${Object.entries(geoNames).map(([k,v])=>`<label><input type="radio" name="scope" value="${k}" ${geo.scope===k?'checked':''}>${v}</label>`).join('')}</div>
  <div class="note"><strong>${icon(LocateFixed,17)}Как работает умная география</strong>
  <p>Считаем время до дедлайна, а если он не указан — до старта.</p>
  <p><b>Меньше 3 дней</b> · Срочные события в твоём городе.</p><p><b>3–6 дней</b> · По-прежнему только твой город.</p>
  <p><b>От 7 дней</b> · Шымкент, Алматы и Астана.</p>
  <p><b>От 14 дней</b> · Весь Казахстан и зарубежные финалы с онлайн-отбором.</p></div>
  <label class="online"><input type="checkbox" name="online" ${geo.online?'checked':''}>Включить онлайн-события</label>
  <small>В умном режиме онлайн доступен при любом сроке. Для гибрида учитываем место финала.</small>`,'Применить')
}
function openFilters(){
  openPanel('filters','Фильтры',`${audienceInputs(filters)}<small>Если укажешь оба параметра, проверим все известные ограничения.</small>
  <label>Формат<select name="format">${options({'':'Любой формат',...formats},filters.format)}</select></label>
  <label>Оплата финала<select name="funding">${options({'':'Любые условия',...funding},filters.funding)}</select></label>
  <small>Оплачиваемый финал означает, что организатор покрывает дорогу и проживание. Взнос за участие учитывается отдельно.</small>`,'Применить','<button type="button" data-act="clearFilters">Сбросить</button>')
}
function detail(e){
  const time=s=>date(s,true)+(s.length>10?' по Шымкенту':' · время уточни у организатора')
  openPanel('detail',e.title,`<div class="badges">${e.category.map(badge).join('')}</div>
    <p>${esc(e.portfolio_value_summary)}</p>
    <dl>${Object.entries({'Место':e.format==='online'?e.country:place(e),'Формат':formats[e.format]+(e.format==='hybrid'&&e.online_qualifier?' · онлайн-отбор':''),'Участники':ages(e),'Приём с':e.starts_accepting&&date(e.starts_accepting),'Подать до':e.deadline_iso&&time(e.deadline_iso),'Начало':e.event_date_iso&&time(e.event_date_iso),'Финал':funding[e.final_funding],'Организатор или источник':e.source_name,'Проверено':date(e.verified_at,true)}).filter(([,v])=>v).map(([k,v])=>`<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
    <small>${e.deadline_iso?'Проверь точное время и требования перед подачей.':'Срок подачи не указан. Отсчёт идёт до начала события.'} Оплата финала касается дороги и проживания.</small>`,'',`<a class="primary" href="${esc(e.source_url)}" target="_blank" rel="noopener noreferrer">Открыть источник ${icon(ArrowUpRight)}</a>`)
}
function reset() {filters={};query='';geo={...defaults(),home:geo.home};save('geo',geo)}
function setMode(flag){personal=flag;save('personal',flag); favorites=false;filters={};query=''}
modal.addEventListener('input',()=>{
  const error=modal.querySelector('[role=alert]')
  if(error) error.textContent=''
})
modal.addEventListener('submit',ev=>{
  ev.preventDefault()
  const data=new FormData(ev.target), values=Object.fromEntries(data)
  switch(ev.target.dataset.type){
    case 'geo':geo={...values,online:data.has('online')};save('geo',geo);break
    case 'filters':filters={...filters,...values};break
    case 'profile':
      if (!data.has('interests') || !(values.age||values.grade)) {
        $('[role=alert]').textContent='Выбери хотя бы одно направление и укажи класс или возраст.'
        $('[role=alert]').scrollIntoView({block:'nearest'})
        return
      }
      profile={...values,interests:data.getAll('interests')}
      save('profile',profile);setMode(true);break
  }
  modal.close();render()
})
modal.addEventListener('click',ev=>{if(ev.target===modal) modal.close()})
document.addEventListener('click',ev=>{
  const button=ev.target.closest('button')
  if(!button || button.type==='submit' && button.form) return
  const {act,topic,detail:idx,save:item}=button.dataset
  if(idx!==undefined) return detail(events[idx])
  if(item!==undefined){
    const url=events[item].source_url
    if(saved.has(url)) saved.delete(url);else saved.add(url)
    save('saved',[...saved])
    $('nav').innerHTML=navigation()
    results()
    document.querySelector('[data-save="'+item+'"]')?.focus({preventScroll:true})
    return notice(saved.has(url)?'Добавлено в избранное':'Удалено из избранного')
  }
  if(topic){
    filters.category=topic==='all'?'':topic
    document.querySelectorAll('[data-topic]').forEach(b=>b.setAttribute('aria-pressed',String(button===b)))
    button.scrollIntoView({inline:'nearest',block:'nearest'})
    return results()
  }
  switch(act){
    case 'catalog':favorites=false;filters={};query='';break
    case 'saved':favorites=true;filters={};query='';break
    case 'all':setMode(false);break
    case 'mine':if(!profile) return openProfile();setMode(true);break
    case 'profile':return openProfile()
    case 'geo':return openGeo()
    case 'filters':return openFilters()
    case 'forget':profile=null;save('profile',null);setMode(false);modal.close();break
    case 'clearFilters':filters={category:filters.category};modal.close();break
    case 'reset':reset();break
    case 'expand':reset();setMode(false);geo.scope='all';break
    case 'close':return modal.close()
    default:return
  }
  render()
})
render()
function updateTime(){
  if(modal.open) return
  const now=Date.now()
  for(const card of document.querySelectorAll('article')){
    const e=events[card.querySelector('[data-detail]').dataset.detail]
    if(end(e)<=now){results();return}
    card.querySelector('.time b').textContent=countdown(e,now)
  }
  if(!$('#grid').contains(document.activeElement))results()
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)updateTime()})
setInterval(updateTime,60000)

// Both sites consume the same verified release. Never send profile data.
async function checkRelease(){
  if(document.hidden || modal.open) return
  try {
    const path=location.hostname.endsWith('.vercel.app')?'./live.json':'./catalog.json'
    const response=await fetch(path,{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(10000)})
    if(!response.ok) return
    const next=await response.json()
    if(!validUpdate(next,catalog) || modal.open) return
    catalog=next
    events=next.events
    $('nav').innerHTML=navigation()
    $('footer span').textContent='База обновлена '+date(catalog.updated_at,true)+' · UTC+5'
    results()
  } catch {
    // The last rendered release remains usable offline.
  }
}
if(import.meta.env.PROD && location.protocol!=='file:'){
  checkRelease()
  setInterval(checkRelease,15*60000)
  document.addEventListener('visibilitychange',checkRelease)
}
