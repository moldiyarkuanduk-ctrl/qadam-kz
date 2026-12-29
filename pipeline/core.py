"""Pure validation plus a bounded, read-only HTTP client."""
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlsplit, urljoin
from functools import lru_cache
import json
import os
import re
import time
import unicodedata

import requests
from bs4 import BeautifulSoup
from jsonschema import Draft202012Validator, FormatChecker

DATA = Path(__file__).resolve().parents[1] / 'data'
KZ = timezone(timedelta(hours=5))
UTC = timezone.utc


def read(name, fallback=None):
    f = DATA / (name + '.json')
    return json.loads(f.read_text('utf-8-sig')) if f.exists() else fallback


WATCH = read('watch')
TRUST = {'atcoder.jp', 'astanahub.com', 'daryn.kz', 'www.mlh.com', 'devpost.com',
         't.me', 'news.google.com', 'mymun.com', 'nu.edu.kz', *read('hosts')}
for row in WATCH:
    TRUST.add(urlsplit(row['source_url']).hostname)
    if row.get('secondary'):
        TRUST.add(urlsplit(row['secondary']['url']).hostname)
SCHEMA = Draft202012Validator(read('schema'), format_checker=FormatChecker())


def safe(url):
    u = urlsplit(url)
    if (u.scheme != 'https' or u.hostname not in TRUST or u.port not in (None, 443)
            or u.username is not None or '\\' in url or len(url) > 1300):
        raise ValueError('untrusted URL')
    return u.hostname


@lru_cache(maxsize=180)
def get(url):
    for _ in range(4):
        host = safe(url)
        if host == os.getenv('QADAM_FAIL_HOST'):
            raise TimeoutError('simulated unavailable host')
        for attempt in range(2):
            try:
                with requests.get(url, timeout=(5, 10), stream=True, allow_redirects=False,
                                  headers={'User-Agent': 'StudentEventTracker/1.0'}) as res:
                    if res.is_redirect:
                        url = urljoin(url, res.headers['Location'])
                        break
                    res.raise_for_status()
                    chunks = bytearray()
                    start = time.monotonic()
                    for chunk in res.iter_content(65536):
                        chunks.extend(chunk)
                        if len(chunks) > 4_000_000 or time.monotonic() - start > 15:
                            raise ValueError('page limit')
                    return chunks.decode('utf-8-sig', 'replace')
            except (requests.Timeout, requests.ConnectionError):
                if attempt:
                    raise
                time.sleep(.4)
    raise ValueError('redirect limit')


def clean(s):
    return ' '.join(unicodedata.normalize('NFKC', s).replace('\u200b', '').split())


def visible(html):
    soup = BeautifulSoup(html, 'html.parser')
    for node in soup.select('style,script,template,noscript,[hidden]'):
        node.decompose()
    return clean(soup.get_text(' ', strip=True))


def when(row):
    s = row['deadline_iso'] or row['event_date_iso']
    if len(s) == 10:
        s += 'T23:59:59.999+05:00'
    return datetime.fromisoformat(s)


def key(x):
    return (x['source_url'], x['deadline_iso'] or x['event_date_iso'])


def dedup(rows):
    urls, names, result = set(), set(), []
    for row in rows:
        url = urlsplit(row['source_url'])
        slug = (url.hostname, url.path.rstrip('/'), re.sub(r'(?i)(?:^|&)utm_\w+=[^&]*', '', url.query))
        name = re.sub(r'[\W_]', '', row['title'].casefold()), row['event_date_iso'] or row['deadline_iso']
        if slug not in urls and name not in names:
            result.append(row)
            urls.add(slug)
            names.add(name)
    return result


def validate(row):
    SCHEMA.validate(row)
    safe(row['source_url'])
    if (row['age_min'] or 0) > (row['age_max'] if row['age_max'] is not None else 99):
        raise ValueError('age range')
    if row['deadline_iso'] and row['event_date_iso'] and when(row).astimezone(KZ).date() > when(dict(row, deadline_iso=None)).astimezone(KZ).date():
        raise ValueError('deadline after event')
    if row['format'] == 'offline' and not row['city']:
        raise ValueError('missing location')
    if row.get('starts_accepting', '') > when(row).astimezone(KZ).date().isoformat():
        raise ValueError('registration window')


def verify(candidate, now, fetch=get):
    row = candidate.copy()
    evidence = row.pop('evidence')
    other = row.pop('secondary', None)
    row['discovered_at'] = row['verified_at'] = now.isoformat()
    validate(row)
    if when(row) <= now:
        return None
    if not isinstance(evidence, list) or len(set(map(clean, evidence))) < 3:
        raise ValueError('missing evidence')
    for url, phrases in [(row['source_url'], evidence)] + ([(other['url'], other['evidence'])] if other else []):
        safe(url)
        body = visible(fetch(url)).casefold()
        for phrase in phrases:
            if len(clean(phrase)) < 3 or clean(phrase).casefold() not in body:
                raise ValueError('unconfirmed: ' + clean(phrase)[:65])
    return row
