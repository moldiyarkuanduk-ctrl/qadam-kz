"""Public online contests. Devpost summaries alone do not prove eligibility.

Use the official AtCoder schedule and confirm each round on its own page.
Never copy a submission window or the contest finish into a signup field.
"""

from datetime import datetime, timezone
import logging
import re

from bs4 import BeautifulSoup

INDEX = "https://atcoder.jp/contests/?lang=en"
SERIES = {
    "abc": ("Beginner", "Реши задачи на алгоритмы и приложи к портфолио свой результат и разбор кода."),
    "awc": ("Weekday", "Сравни свои решения с разборами задач и покажи, как удалось ускорить код."),
    "ahc": ("Heuristic", "Сравни несколько алгоритмов для одной задачи и покажи, как менялся результат."),
}
OPEN = "Can Participate: All"
LOG = logging.getLogger(__name__)


def _text(node):
    return " ".join(node.stripped_strings) if node else ""


def _round(get, path, series, number, scheduled, listed):
    url = "https://atcoder.jp" + path + "?lang=en"
    page = BeautifulSoup(get(url), "html.parser")
    name, summary = SERIES[series]
    title = f"AtCoder {name} Contest {number}"
    if series == "awc" and title + " Beta" in listed:
        title += " Beta"
    if listed != _text(page.find("h1")) or title not in listed:
        raise ValueError("title mismatch")
    if scheduled != _text(page.select_one(".contest-duration time")):
        raise ValueError("start mismatch")
    if not any(_text(tag) == OPEN for tag in page.find_all("span")):
        raise ValueError("open participation not confirmed")
    description = page.select_one('meta[name="description"]')
    if not description or "programming contests online" not in description.get("content", ""):
        raise ValueError("online format not confirmed")
    start = datetime.strptime(scheduled, "%Y-%m-%d %H:%M:%S%z")
    if start <= datetime.now(timezone.utc):
        return None
    return {
        "title": title,
        "category": ["it", "olympiad"],
        "source_name": "AtCoder",
        "source_url": url,
        "city": None,
        "country": "Мир",
        "format": "online",
        "online_qualifier": True,
        "final_funding": "unknown",
        "age_min": None,
        "age_max": None,
        "grades": [],
        "deadline_iso": None,
        "event_date_iso": start.isoformat(),
        "portfolio_value_summary": summary,
        "evidence": [title, scheduled, OPEN],
    }


def discover(get):
    """Fetch a bounded number of upcoming rounds, isolating individual failures."""
    index = BeautifulSoup(get(INDEX), "html.parser")
    tables = index.select("#contest-table-daily, #contest-table-upcoming")
    if not tables:
        raise ValueError("AtCoder: missing schedule")
    events, seen = [], set()
    for table in tables:
        for row in table.select("tbody tr"):
            link = row.find("a", href=re.compile(r"^/contests/(abc|awc|ahc)\d{3,6}$"))
            if not link or link["href"] in seen or len(seen) >= 8:
                continue
            path = link["href"]
            seen.add(path)
            key = path.split("/")[-1]
            try:
                event = _round(get, path, key[:3], key[3:], _text(row.find("time")), _text(link))
                if event:
                    events.append(event)
            except Exception as error:
                LOG.warning("AtCoder %s skipped (%s)", key, type(error).__name__)
    return sorted(events, key=lambda event: event["event_date_iso"])
