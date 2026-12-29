import {end,formats,funding} from './catalog.js'
const kinds=['it','stem','olympiad','diplomacy','creative','volunteer','business','science']
const validText=s=>typeof s==='string' && s.length>0 && !/[<>]/.test(s)
export function validUpdate(data,current) {
  if(!(Date.parse(data?.updated_at)>Date.parse(current.updated_at)) || !Array.isArray(data.events)) return false
  try {
    return data.events.every(e=>
      e && [e.source_name,e.title,e.country,e.portfolio_value_summary].every(validText)
      && new URL(e.source_url).protocol==='https:' && validText(e.source_url)
      && Array.isArray(e.category) && e.category.length && e.category.every(k=>kinds.includes(k))
      && Object.hasOwn(formats,e.format) && Object.hasOwn(funding,e.final_funding)
      && [e.age_min,e.age_max].every(v=>v===null || Number.isInteger(v))
      && Array.isArray(e.grades) && e.grades.every(Number.isInteger)
      && typeof e.online_qualifier==='boolean' && Number.isFinite(end(e))
      && [e.deadline_iso,e.event_date_iso,e.verified_at,e.discovered_at,e.starts_accepting]
        .every(s=>s==null || (typeof s==='string' && Number.isFinite(Date.parse(s)))))
  } catch {return false}
}
