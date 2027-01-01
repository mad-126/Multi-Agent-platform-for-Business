"""Owner-only operational metrics. Never read conversation text or instructions."""
import math
from datetime import UTC, datetime, timedelta

SCHEMA = """
CREATE TABLE IF NOT EXISTS agent_limits(key TEXT PRIMARY KEY, usd REAL NOT NULL);
CREATE INDEX IF NOT EXISTS usage_time ON ai_usage(created);
CREATE VIEW IF NOT EXISTS metered_agents AS
 SELECT *, CASE WHEN kind='agent' THEN 'team:'||agent
                WHEN kind IN ('personal','core-assist','knowledge') AND agent LIKE '#%' THEN 'personal:'||agent
                WHEN kind IN ('personal','core-assist') THEN 'legacy'
                ELSE 'core' END AS unit FROM ai_usage;
"""


def catalog(db, org):
    rows = {'core':dict(name='Core',actor='')}
    for a in org['agents']:
        rows['team:'+a['name']] = dict(name=a['name'],actor='')
    for r in db.execute('SELECT id,email FROM personal_agents ORDER BY id'):
        tag = '#'+str(r['id'])
        rows['personal:'+tag] = dict(name=tag,actor=r['email'])
    return rows


def amount(value):
    if not isinstance(value,str) or len(value)>24:
        raise ValueError('invalid')
    number = float(value)
    if not math.isfinite(number) or not 0<=number<=1e6:
        raise ValueError('invalid')
    return number


def set_limit(db, org, key, value):
    if not isinstance(key,str) or key not in catalog(db,org):
        raise ValueError('invalid')
    if value=='':
        db.execute('DELETE FROM agent_limits WHERE key=?',(key,))
    else:
        db.execute('INSERT OR REPLACE INTO agent_limits VALUES(?,?)',(key,amount(value)))


def authorize(db, key, route):
    limit = db.execute('SELECT usd FROM agent_limits WHERE key=?',(key,)).fetchone()
    if not limit:
        return
    used = db.execute("""SELECT COALESCE(SUM(usd),0) FROM metered_agents
        WHERE created>=datetime('now','start of month') AND unit=?""",(key,)).fetchone()[0]
    if used>=limit[0]:
        raise ValueError('budget')
    if 'inputRate' not in route or 'outputRate' not in route:
        raise ValueError('unpriced')


def report(db, org, days):
    if type(days) is not int or days not in (1,7,30):
        raise ValueError('invalid')
    today = datetime.now(UTC).date()
    since = (today-timedelta(days=days-1)).isoformat()
    month = today.replace(day=1).isoformat()
    def metrics(group, start):
        return {r['k']:dict(calls=r['calls'],errors=r['errors'],usd=r['usd'],unknown=r['unknown'],
                            last=r['last']) for r in db.execute(f"""
            SELECT {group} k, COUNT(*) calls, SUM(1-ok) errors, COALESCE(SUM(usd),0) usd,
                   COUNT(*)-COUNT(usd) unknown, MAX(created) last
            FROM metered_agents WHERE created>=? GROUP BY {group}""",(start,))}
    empty = dict(calls=0,errors=0,usd=0,unknown=0,last=None)
    actors,units,monthly = metrics('actor',since),metrics('unit',since),metrics('unit',month)
    caps = dict(db.execute('SELECT key,usd FROM agent_limits'))
    agents = []
    for key,info in catalog(db,org).items():
        agents.append(dict(key=key,**info,**units.get(key,empty),cap=caps.get(key),
                           month=monthly.get(key,empty)))
    people = [dict(**dict(r),**actors.get(r['email'],empty)) for r in db.execute("""
        SELECT p.name,p.email,p.dept,COUNT(a.id) active,
               COUNT(CASE WHEN m.due<date('now') THEN 1 END) late
        FROM people p LEFT JOIN assignments a ON a.actor=p.email AND a.state!='accepted'
        LEFT JOIN missions m ON m.id=a.mission GROUP BY p.email ORDER BY p.name,p.email""")]
    daily = dict(db.execute("""SELECT COUNT(*) calls, COALESCE(SUM(1-ok),0) errors,
        COALESCE(SUM(usd),0) usd, COUNT(*)-COUNT(usd) unknown, COUNT(DISTINCT actor) users
        FROM ai_usage WHERE created>=?""",(today.isoformat(),)).fetchone())
    daily.update(dict(db.execute("""SELECT
        COUNT(CASE WHEN state='accepted' AND updated>=date('now') THEN 1 END) accepted,
        COUNT(CASE WHEN state='review' THEN 1 END) review,
        COUNT(CASE WHEN state!='accepted' AND due<date('now') THEN 1 END) late,
        COUNT(CASE WHEN state!='accepted' AND actor IN (SELECT email FROM suspended) THEN 1 END) blocked
        FROM assignments JOIN missions ON mission=missions.id""").fetchone()))
    daily['reached'] = sum(a['cap'] is not None and a['month']['usd']>=a['cap'] for a in agents)
    return dict(today=today.isoformat(),since=since,daily=daily,agents=agents,people=people,
                legacy=units.get('legacy',empty))

