"""Independent leads from public indexes, organizers, MLH and Telegram.
Only approved first-party URLs are followed. Index snippets are never facts.
"""
from urllib.parse import urljoin, quote_plus, urlsplit
import re
from bs4 import BeautifulSoup
from .core import clean, safe, visible, get, TRUST, WATCH
from .model import classify

FEEDS = {
    'web': ['https://astanahub.com/ru/event/', 'https://daryn.kz/', 'https://eurasia-institute.kz/ru/olympiads',
            'https://nu.edu.kz/news/', 'https://news.google.com/rss/search?hl=ru&gl=KZ&ceid=KZ:ru&q=' +
            quote_plus('олимпиада OR хакатон школьников Казахстан when:14d')],
    'international': ['https://www.mlh.com/events', 'https://mymun.com/conferences',
                      'https://devpost.com/api/hackathons?status%5B%5D=open&order_by=deadline'],
    'social': ['https://t.me/s/astana_hub', 'https://t.me/s/daryn_centre', 'https://t.me/s/shymkenthub',
               'https://news.google.com/rss/search?hl=ru&gl=KZ&ceid=KZ:ru&q=' +
               quote_plus('(site:instagram.com OR site:tiktok.com OR site:t.me) хакатон школьники')],
}
KNOWN = {row['source_url']:row for row in WATCH}
INDEX = {'t.me', 'news.google.com', 'devpost.com', 'www.mlh.com'}
# Russian-language regional announcements with an explicit application deadline.
MONTHS = 'января февраля марта апреля мая июня июля августа сентября октября ноября декабря'.split()
SUMMARY = dict(it='Приложи к портфолио код и разбор своего решения.', stem='Покажи ход работы над технической задачей.',
               olympiad='Добавь результат олимпиады и разбор сложной задачи.', science='Опиши метод и результаты исследования.',
               creative='Сохрани работу и расскажи о творческом замысле.', business='Представь свою бизнес-идею и план проверки спроса.',
               diplomacy='Покажи, как ты строишь аргументацию и отвечаешь на возражения.',
               volunteer='Опиши свою роль в проекте и его результат для участников.')


def extract(url, html):
    """Strict template for a new RU announcement, with no inferred age or year."""
    soup = BeautifulSoup(html, 'html.parser')
    h = soup.select_one('h1')
    article = soup.select_one('article') or soup.select_one('main')
    if urlsplit(url).hostname == 'connect.ustem.kz':
        from .ustem import parse
        return parse(url,html)
    if urlsplit(url).hostname == 'mymun.com':
        from .mun import parse
        return parse(url,html)
    if not h or not article or not urlsplit(url).hostname.endswith('.kz'):
        return
    title, text = clean(h.get_text(' ')), visible(str(article))
    cat, score = classify(title)
    if score < .12 or len(text) > 9000 or not 7 < len(title) < 150:
        return
    if re.search(r'закрыт|отмен|приостанов|перенес|заверш|только для|кроме|не допуска|итоги|победители конкурса', text, re.I):
        return
    cutoff = re.findall(r'(?:регистрация|при[её]м заявок)\s+(?:открыт[а]?\s+)?до\s+(\d{1,2})\s+([а-я]+)\s+(20\d\d)', text, re.I)
    grades = re.findall(r'(?:учащихс[я]|учеников|школьников)\s+(\d{1,2})\s*[–—-]\s*(\d{1,2})\s+классов', text, re.I)
    formats = re.findall(r'формат(?: проведения)?\s*[:—–-]\s*(онлайн|офлайн)\b', text, re.I)
    if (len(cutoff), len(grades), len(formats)) != (1, 1, 1):
        return
    day, month, year = cutoff[0]
    lo, hi = map(int, grades[0])
    online = formats[0].lower() == 'онлайн'
    cities = set(re.findall(r'(?:город|место проведения)\s*[:—–-]\s*(Шымкент|Алматы|Астана)\b', text, re.I))
    if hi < lo or (not online and len(cities) != 1) or (online and re.search(r'офлайн|очно\b|очный',text,re.I)):
        return
    return dict(title=title, source_url=url, source_name=urlsplit(url).hostname, category=[cat],
                city=None if online else cities.pop().capitalize(), country='Казахстан', grades=list(range(lo, hi+1)),
                age_min=None, age_max=None, format='online' if online else 'offline', online_qualifier=False,
                deadline_iso=f'{year}-{MONTHS.index(month.lower())+1:02d}-{int(day):02d}', event_date_iso=None,
                portfolio_value_summary=SUMMARY[cat], final_funding='unknown',
                evidence=[title, ' '.join(cutoff[0]), formats[0]])


def links(url, html):
    if urlsplit(url).hostname == 'devpost.com':
        import json
        for item in json.loads(html)['hackathons'][:30]:
            yield item['url'], item['title']
        return
    if urlsplit(url).hostname == 'news.google.com':
        from xml.etree.ElementTree import fromstring
        for item in fromstring(html).iter('item'):
            # Resolve a headline via the publisher's public index. Never decode redirects.
            publisher = item.find('source')
            if publisher is not None:
                yield publisher.get('url', ''), item.findtext('title', '')
        return
    soup = BeautifulSoup(html, 'html.parser')
    for a in soup.select('a[href]'):
        post = a.find_parent(class_='tgme_widget_message_text')
        if urlsplit(url).hostname == 't.me' and post is None:
            continue
        yield urljoin(url, a['href']).split('#')[0], clean((post or a).get_text(' '))


def scan(url, fetch=get):
    ranked = {}
    count = 0
    for link, text in links(url, fetch(url)):
        if count >= 180:
            break
        count += 1
        if len(text) < 5 or link == url:
            continue
        _, score = classify(text)
        if score < .075:
            continue
        try:
            if safe(link) in INDEX:
                continue
        except ValueError:
            continue
        ranked[link] = score
    events, errors = [], 0
    for link in sorted(ranked, key=ranked.get, reverse=True)[:5]:
        try:
            if link in KNOWN:
                events.append(KNOWN[link])
                continue
            html = fetch(link)
            if urlsplit(link).path in ('', '/') and urlsplit(url).hostname == 'news.google.com':
                for direct, title in links(link, html):
                    if classify(title)[1] > .12 and safe(direct) == safe(link) and direct != link:
                        link, html = direct, fetch(direct)
                        break
            event = extract(link, html)
            if event:
                events.append(event)
        except Exception:
            errors += 1
    print(f'index {urlsplit(url).hostname}: {count} links, {len(ranked)} trusted leads, {errors} failed, {len(events)} candidates')
    return events
