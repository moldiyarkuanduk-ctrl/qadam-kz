"""Conservative mymun adapter. Avoid confusing chair and delegate deadlines."""
import re
from datetime import date
from urllib.parse import urljoin
from bs4 import BeautifulSoup
from .core import clean, visible
from .model import classify

INDEX = 'https://mymun.com/conferences/online'
MONTH = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split()
STAMP = r'([A-Z][a-z]{2}) (\d{1,2})(?:–\d{1,2})?, (20\d\d)'


def day(match):
    mon, num, year = match
    return date(int(year), MONTH.index(mon)+1, int(num)).isoformat()


def parse(url, html):
    heading = BeautifulSoup(html,'html.parser').find('h1')
    if not heading:
        return
    title = clean(heading.get_text(' '))
    text = visible(html)
    header = text.split('Overview')[0][:1000]
    start = re.search('Conference Online '+STAMP+' Free delegate fee',header)
    audience = re.search(r'High school and university students|Students of all levels|Middle and high school students',header)
    apply = re.search(r'Applications Open [A-Z][a-z]{2} \d{1,2}, 20\d\d – '+STAMP+r' (?:Same dates for every role )?Delegates\b',header)
    if not (start and audience and apply and 'Verified Apply now' in header):
        return
    if day(apply.groups()) > day(start.groups()):
        return
    statement = text.partition('Overview')[2][:1200]
    worldwide = re.search(r'around the world|from all countries|students worldwide',statement,re.I)
    if not worldwide or re.search(r'\b(recruiting|residents only|domestic only|cancelled|postponed)\b', text,re.I):
        return
    category, score = classify(title+' Model United Nations')
    if category!='diplomacy' or score<.1:
        return
    return dict(title=title, source_url=url, source_name='myMUN', category=[category], country='Мир',
                city=None, format='online', online_qualifier=False, grades=[], age_min=None, age_max=None,
                eligibility_text='Старшеклассники и студенты' if audience[0].startswith('High') else 'Школьники и студенты',
                deadline_iso=day(apply.groups()), event_date_iso=day(start.groups()), final_funding='unknown',
                portfolio_value_summary='Подготовь позицию страны и представь её в комитете Модели ООН. Для делегатов участие бесплатное.',
                evidence=[title,start[0],audience[0],apply[0],worldwide[0]])


def discover(get):
    soup = BeautifulSoup(get(INDEX),'html.parser')
    paths = dict.fromkeys(a['href'] for a in soup.find_all('a',href=re.compile(r'^/conferences/[a-z0-9-]+-20\d\d$')))
    result = []
    for path in list(paths)[:10]:
        url = urljoin(INDEX, path)
        try:
            candidate = parse(url,get(url))
            if candidate:
                result.append(candidate)
        except Exception as exc:
            print('myMUN page skipped',type(exc).__name__)
    return result
