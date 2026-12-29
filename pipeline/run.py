"""python -m pipeline.run. A failed feed never replaces good data with an empty feed."""
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timedelta
import json
from urllib.parse import urlsplit
import requests
from .core import WATCH, UTC, DATA, key, read, dedup, get, verify, validate, when
from .model import classify
from .discovery import scan, FEEDS
from . import atcoder, mun, ustem
from .core import safe
from .discovery import KNOWN, extract


def collect(agent, watch, fetch=get):
    events, errors = list(watch), 0
    jobs = {url: (lambda u=url: scan(u, fetch)) for url in FEEDS[agent]}
    if agent == 'web':
        jobs[ustem.INDEX] = lambda: ustem.discover(fetch)
    if agent == 'international':
        jobs[atcoder.INDEX] = lambda: atcoder.discover(fetch)
        jobs[mun.INDEX] = lambda: mun.discover(fetch)
    with ThreadPoolExecutor(max_workers=4) as pool:
        tasks = {pool.submit(fn): urlsplit(url).hostname for url, fn in jobs.items()}
        for task in as_completed(tasks):
            try:
                events.extend(task.result())
            except Exception as error:
                errors += 1
                print(agent, tasks[task], 'unavailable:', type(error).__name__)
    ranked = sorted(events, key=lambda e: classify(e['title'])[1], reverse=True)
    print(agent, len(ranked), 'candidates,', errors, 'index errors')
    return ranked


def refresh(candidates, previous, now, fetch=get):
    prior = {key(row): row for row in previous if when(row) > now}
    accepted, rejected, retained = [], 0, 0
    with ThreadPoolExecutor(max_workers=8) as pool:
        calls = [(item, pool.submit(verify, item, now, fetch)) for item in candidates]
        for raw, call in calls:
            try:
                row = call.result()
                if row:
                    if key(row) in prior:
                        row['discovered_at'] = prior[key(row)]['discovered_at']
                    accepted.append(row)
            except (requests.RequestException, TimeoutError) as error:
                status = getattr(getattr(error, 'response', None), 'status_code', None)
                old = prior.get(key(raw))
                if (old and status not in (404, 410)
                        and now - datetime.fromisoformat(old['verified_at']) < timedelta(hours=48)):
                    accepted.append(old)
                    retained += 1
                else:
                    rejected += 1
                print('network', urlsplit(raw['source_url']).hostname, status or type(error).__name__)
            except Exception as error:
                rejected += 1
                print('excluded', type(error).__name__, str(error)[:90] if type(error) is ValueError else '')
    unique = dedup(accepted)
    print(f'verified={len(accepted)-retained}, cached={retained}, excluded={rejected}, duplicates={len(accepted)-len(unique)}, active={len(unique)}')
    return sorted(unique, key=when)


def from_link(url, fetch=get):
    # Dot fields are untrusted. Parse the URL independently.
    safe(url)
    if url in KNOWN:
        return KNOWN[url]
    if urlsplit(url).hostname == 'atcoder.jp':
        return next((e for e in atcoder.discover(fetch) if e['source_url']==url), None)
    return extract(url, fetch(url))


def recheck(candidates, old, now, fetch=get):
    found = {item['source_url'] for item in candidates}
    extra, cache = [], []
    for item in old:
        url = item['source_url']
        if url in found or when(item) <= now:
            continue
        try:
            if item['source_name']=='AtCoder':
                from datetime import timezone
                stamp = when(item).astimezone(timezone(timedelta(hours=9))).strftime('%Y-%m-%d %H:%M:%S%z')
                extra.append(dict({k:v for k,v in item.items() if k not in ('verified_at','discovered_at')},
                                  evidence=[item['title'],stamp,atcoder.OPEN]))
            else:
                candidate = from_link(url,fetch)
                if candidate:
                    extra.append(candidate)
        except (requests.RequestException, TimeoutError) as exc:
            status = getattr(getattr(exc, 'response', None), 'status_code', None)
            if status not in (404,410) and now-datetime.fromisoformat(item['verified_at']) < timedelta(hours=48):
                cache.append(item)
            print('recheck unavailable',type(exc).__name__)
        except Exception as exc:
            print('recheck rejected',type(exc).__name__)
    return extra,cache


def main():
    now = datetime.now(UTC)
    groups = {'web': [], 'international': [], 'social': []}
    for item in WATCH:
        groups['web' if item['country'] == 'Казахстан' else 'international'].append(item)
    old = read('catalog', {'events': []})['events']
    candidates = []
    with ThreadPoolExecutor(max_workers=3) as pool:
        for agent, job in [(name, pool.submit(collect, name, watch)) for name, watch in groups.items()]:
            try:
                candidates.extend(job.result())
            except Exception as error:
                print(agent, 'failed', type(error).__name__)
                candidates.extend(groups[agent])
    imported = read('dot', [])
    if not isinstance(imported, list):
        raise ValueError('Dot import must be an array')
    for item in imported[:40]:
        try:
            result = from_link(item if isinstance(item, str) else item['source_url'])
            if result:
                candidates.append(result)
            else:
                print('Dot: no matching verified template')
        except Exception as exc:
            print('Dot: skipped',type(exc).__name__)
    fallbacks, cache = recheck(candidates, old, now)
    rows = refresh(candidates + fallbacks, old, now)
    rows = sorted(dedup(rows+cache), key=when)
    if not rows and any(when(r) > now for r in old):
        raise RuntimeError('Empty response with active previous records. Keeping last build.')
    for row in rows:
        validate(row)
    tmp = DATA / 'catalog.tmp'
    tmp.write_text(json.dumps({'updated_at':now.isoformat(),'events':rows}, ensure_ascii=False,indent=2)+'\n', encoding='utf-8')
    tmp.replace(DATA / 'catalog.json')


if __name__ == '__main__':
    main()
