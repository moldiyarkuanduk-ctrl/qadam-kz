"""Reproducible multilingual classification on CPU, no prompts or API."""
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity
from .core import WATCH

SEEDS = {
    'it': 'программирование бағдарламалау код хакатон IT coding hackathon developer programming AtCoder contest',
    'stem': 'инженерия технологии STEM робототехника робототехникасы дрон robotics engineering FIRST robot',
    'olympiad': 'предметная олимпиада математика олимпиадасы олимпиад олимпиада школьников есеп math olympiad',
    'science': 'ғылыми жоба исследования научный проект наука research science experiment conference',
    'business': 'предпринимательство кәсіпкерлік стартап startup entrepreneur business innovation pitch',
    'creative': 'өнер шығармашылық конкурс рисунков фото творчество эссе art photography essay writing design',
    'diplomacy': 'дебаты дебат модель оон дипломатия пікірсайыс Model United Nations MUN debate diplomacy',
    'volunteer': 'волонтеры волонтёрство еріктілер волонтерство volunteer volunteering service',
}
LABELS = list(SEEDS)
TRAIN = [words + ' ' + ' '.join(r['title'] for r in WATCH if r['category'][0] == cls)
         for cls, words in SEEDS.items()]
VEC = TfidfVectorizer(analyzer='char_wb', ngram_range=(3, 5), sublinear_tf=True)
MATRIX = VEC.fit_transform(TRAIN)


def classify(text):
    scores = cosine_similarity(VEC.transform([text[:1500]]), MATRIX)[0]
    index = int(scores.argmax())
    return LABELS[index], float(scores[index])
