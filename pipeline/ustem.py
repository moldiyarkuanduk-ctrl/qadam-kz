"""FIRST Kazakhstan listings in Kazakh. Only explicitly open school divisions."""
from datetime import date
from urllib.parse import urljoin
import re
from bs4 import BeautifulSoup
from .core import clean, visible
from .model import classify

INDEX='https://connect.ustem.kz/events?open=1'
MONTHS='қаңтар ақпан наурыз сәуір мамыр маусым шілде тамыз қыркүйек қазан қараша желтоқсан'.split()
DATE = r'(20\d\d) ж\. (\d{1,2})(?:[-–]\d{1,2})? ([а-яіғұқңөүә]+)'


def decode(m):
    return date(int(m[1]), MONTHS.index(m[3])+1,int(m[2])).isoformat()


def parse(url,html):
    text=visible(html)
    h=BeautifulSoup(html,'html.parser').find('h1')
    if not h or 'Дивизиондар' not in text:
        return
    title=clean(h.get_text(' '))
    first,divisions=text.split('Дивизиондар',1)
    fll=re.search(r'(?:FIRST LEGO League|FLL) (?:Discover|Explore|Challenge) Өтінімдер: \d+ Тіркеу ашық',divisions)
    if not fll or 'Тіркеу Тіркеу ашық' not in first or 'Тіркеу жабық' in divisions:
        return
    category,score=classify(title+' FIRST robotics')
    if category!='stem' or score<.08:
        return
    row=dict(title=title,category=['stem'],source_name='USTEM Connect',source_url=url,
             city=None,country='Казахстан',format='offline',online_qualifier=False,final_funding='unknown',
             eligibility_text='Команды FIRST',age_min=None,age_max=None,grades=[],
             deadline_iso=None,event_date_iso=None,evidence=[title,'Тіркеу Тіркеу ашық',fll[0]])
    if 'Онлайн-тапсырма' in first:
        end=re.search(r'Жұмыстарды қабылдау 20\d\d ж\. \d+ \S+ - '+DATE,first)
        if not end or 'FIRST онлайн іріктеуі' not in first or 'Офлайн' in first:
            return
        row.update(format='online',online_qualifier=True,deadline_iso=decode(end),
                   portfolio_value_summary='Выполни задания FIRST в соцсетях и собери публикации команды в портфолио. Указан последний день приёма работ.',
                   category=['stem','creative'])
        row['evidence'] += [end[0],'FIRST онлайн іріктеуі']
        return row
    where=re.search(r'Қайда [^↗]{0,145}?(Астана|Шымкент|Алматы) қ\.',first)
    if not where:
        return
    row['city']=where[1]
    row['evidence'].append(where[0])
    if 'тек командалар үшін' in first:
        if not ('Шымкент, Жамбыл облысы, Қызылорда облысы, Түркістан облысы' in first and where[1]=='Шымкент'):
            return
        row['evidence'].append('Шымкент, Жамбыл облысы, Қызылорда облысы, Түркістан облысы')
        row['eligibility_text']='Команды FIRST юга Казахстана'
    when=re.search('Қашан '+DATE,first)
    cutoff=re.search('Тіркеу Тіркеу ашық '+DATE+' дейін',first)
    if not cutoff and not when:
        return
    if when:
        row['event_date_iso']=decode(when)
        row['evidence'].append(when[0])
    if cutoff:
        row['deadline_iso']=decode(cutoff)
        row['evidence'].append(cutoff[0])
    deadlines=list(re.finditer('Тіркеу ашық '+DATE+' дейін',divisions))
    row['portfolio_value_summary']='Покажи командный проект по робототехнике. Уточни возраст и правила своего дивизиона у наставника.'
    if deadlines:
        values={decode(m) for m in deadlines}
        if len(values)!=1 or not cutoff or min(values) < decode(cutoff):
            return
        if min(values)!=decode(cutoff):
            d=date.fromisoformat(min(values))
            row['portfolio_value_summary']=('Покажи командный проект по робототехнике. Общий срок раньше, чем в дивизионах '
                                            f'({d:%d.%m}). Уточни у наставника, принимают ли заявки.')
            row['evidence'].append(deadlines[0][0])
    return row


def discover(get):
    soup=BeautifulSoup(get(INDEX),'html.parser')
    result=[]
    for a in soup.select('a[href^="/events/"]')[:15]:
        if not re.search(r'FLL |FIRST LEGO League',a.get_text(' ',strip=True)):
            continue
        url=urljoin(INDEX,a['href'])
        try:
            row=parse(url,get(url))
            if row:
                result.append(row)
        except Exception as error:
            print('USTEM page skipped',type(error).__name__)
    return result
