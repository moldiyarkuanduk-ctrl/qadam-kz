export const DAY = 86400000
export const formats = { online:'Онлайн', offline:'Офлайн', hybrid:'Гибрид' }
export const funding = { funded:'Оплачиваемый финал', partial:'Частично оплачиваемый', unfunded:'Неоплачиваемый финал', unknown:'Нет данных об оплате' }
export const cities = ['Шымкент','Алматы','Астана']
export function instant(s) {
  return Date.parse(s.length===10 ? s+'T23:59:59.999+05:00' : s)
}
export const end = e => instant(e.deadline_iso || e.event_date_iso)
export function inRange(e, geo, now) {
  const left = end(e)-now
  if (!(left > 0)) return false
  if (e.format === 'online' && geo.online === false) return false
  if (geo.scope === 'all') return true
  const local = e.country==='Казахстан'
  if (geo.scope === 'kz') return local
  if (geo.scope === 'city') return local && e.city===geo.home
  if (e.format === 'online') return true
  if (local && e.city===geo.home) return true
  if (left < 7*DAY) return false
  if (local && cities.includes(e.city)) return true
  return left >= 14*DAY && (local || e.online_qualifier)
}
export function audience(e, {age, grade}, profile=false) {
  const hasAge = e.age_min!=null || e.age_max!=null
  const hasGrade = e.grades.length>0
  if (grade && hasGrade && !e.grades.includes(+grade)) return false
  if (age && ((e.age_min!=null && +age<e.age_min) || (e.age_max!=null && +age>e.age_max))) return false
  if (!profile) {
    if (grade && !age && !hasGrade && (hasAge || e.eligibility_text)) return false
    if (age && !grade && !hasAge && (hasGrade || e.eligibility_text)) return false
    if ((grade||age) && e.eligibility_text && !hasAge && !hasGrade) return false
  } else {
    if (grade && !age && hasAge && (+grade+7<(e.age_min??0) || +grade+5>(e.age_max??99))) return false
    if (age && !grade && hasGrade && !e.grades.some(g=>+age>=g+5 && +age<=g+7)) return false
    if (e.eligibility_text?.startsWith('Старшеклассники') && ((grade && +grade<9) || (age && +age<14))) return false
  }
  return true
}
export function matches(e, f, geo, now, profile) {
  if (!inRange(e,geo,now)) return false
  if (profile && (!profile.interests.some(k=>e.category.includes(k)) || !audience(e,profile,true))) return false
  return (!f.category || e.category.includes(f.category)) && (!f.format || f.format===e.format)
    && (!f.funding || e.final_funding===f.funding) && audience(e,f)
}
export function order(rows, sort, now) {
  if (sort==='soon') return rows.sort((a,b)=>end(a)-end(b))
  if (sort==='new') return rows.sort((a,b)=>Date.parse(b.discovered_at)-Date.parse(a.discovered_at))
  // Urgent rounds first. Interleave topics, with a preference for local opportunities.
  const used = {}, result = []
  const rank = e => (end(e)-now < 3*DAY ? -100 : 0) + (end(e)-now)/DAY
    + (used[e.category[0]]||0)*36 - (e.country==='Казахстан'?15:0)
  while(rows.length) {
    let best=0
    rows.forEach((e,i)=>{if(rank(e)<rank(rows[best])) best=i})
    const [e]=rows.splice(best,1)
    result.push(e)
    used[e.category[0]]=(used[e.category[0]]||0)+1
  }
  return result
}
