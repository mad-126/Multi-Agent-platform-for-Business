"""Weekly KPI ledger. Metrics are keyed by department, branch, name and unit."""
import csv
import io
import json
import math
from datetime import date, timedelta

FIELDS = ('department', 'branch', 'metric', 'unit', 'period', 'value', 'target', 'goal')
SCHEMA = """
CREATE TABLE IF NOT EXISTS observations(
 id INTEGER PRIMARY KEY, dept TEXT, series TEXT, period TEXT, body TEXT,
 UNIQUE(series,period));
CREATE TABLE IF NOT EXISTS actions(
 id INTEGER PRIMARY KEY, dept TEXT, request TEXT, author TEXT, body TEXT,
 UNIQUE(author,request));
CREATE TABLE IF NOT EXISTS events(
 id INTEGER PRIMARY KEY, dept TEXT, actor TEXT, event TEXT, ref INTEGER,
 at TEXT DEFAULT CURRENT_TIMESTAMP);
"""


def check(condition, message='invalid'):
    if not condition:
        raise ValueError(message)


class Cell(ValueError):
    """A value or target that is not a number, named by its line and field.
    The cell itself is never carried, so no row of the file can reach a message."""

    def __init__(self, line, field):
        super().__init__('csv-value')
        self.line = line
        self.field = field


def scope(org, user):
    return org['departments'] if user['role'] in ('Owner', 'Executive', 'Administrator') else [user['dept']]


def day(s):
    check(date.fromisoformat(s).isoformat() == s)
    return s


def number(s):
    if not s:
        return None
    v = float(s.replace(',', '.'))
    check(math.isfinite(v) and abs(v) <= 1e15, 'csv')
    return v


def parse(data, allowed):
    check(data.get('sep', ',') in (',',';'), 'csv')
    reader = csv.reader(io.StringIO(data['csv'].lstrip('\ufeff')), delimiter=data.get('sep', ','))
    headers = next(reader, [])
    check(headers and len(set(headers)) == len(headers), 'csv')
    mapping = data.get('mapping', {})
    columns = [mapping.get(k, k) for k in FIELDS]
    check(set(columns) <= set(headers) and len(set(columns)) == len(FIELDS), 'csv')
    indices = [headers.index(c) for c in columns]
    result, seen = [], set()
    for row in reader:
        if not row:
            continue
        check(len(row) == len(headers) and len(result) < 500, 'csv')
        item = {k: row[i].strip() for k, i in zip(FIELDS, indices)}
        check(item['department'] in allowed, 'denied')
        check(all(0 < len(item[k]) <= 80 for k in FIELDS[:4]) and item['goal'] in ('up','down'), 'csv')
        day(item['period'])
        for k in ('value', 'target'):
            try:
                item[k] = number(item[k])
            except ValueError:
                raise Cell(reader.line_num, k) from None
        key = json.dumps([item[k] for k in FIELDS[:4]])
        check((key, item['period']) not in seen, 'conflict')
        seen.add((key, item['period']))
        item.update(series=key, source=str(data.get('file','CSV'))[:120], line=reader.line_num)
        result.append(item)
    check(result, 'csv')
    return result


def import_rows(db, data, allowed, actor, save):
    items = parse(data, allowed)
    changes = []
    if save:
        db.execute('BEGIN IMMEDIATE')
    for item in items:
        old = db.execute('SELECT body FROM observations WHERE series=? AND period=?',
                         (item['series'], item['period'])).fetchone()
        if old:
            prev = json.loads(old[0])
            check(all(prev[k] == item[k] for k in FIELDS), 'conflict')
        else:
            changes.append(item)
    if save:
        for i in changes:
            ref = db.execute('INSERT INTO observations(dept,series,period,body) VALUES(?,?,?,?)',
                             (i['department'], i['series'], i['period'], json.dumps(i))).lastrowid
            record(db, i['department'], actor, 'import', ref)
    return dict(total=len(items), added=len(changes), preview=changes[:5])


def record(db, dept, actor, event, ref):
    db.execute('INSERT INTO events(dept,actor,event,ref) VALUES(?,?,?,?)', (dept,actor,event,ref))


def verdict(value, target, goal):
    if value is None or target is None:
        return 'unknown'
    ok = value >= target if goal == 'up' else value <= target
    return 'met' if ok else 'miss'


def ledger(db, allowed):
    series = {}
    actions = []
    for r in db.execute('SELECT * FROM observations ORDER BY period,id'):
        if r['dept'] in allowed:
            x = dict(json.loads(r['body']), id=r['id'])
            x['status'] = verdict(x['value'],x['target'],x['goal'])
            series.setdefault(r['series'], []).append(x)
    for r in db.execute('SELECT * FROM actions ORDER BY id DESC'):
        if r['dept'] not in allowed:
            continue
        x = dict(json.loads(r['body']), id=r['id'], author=r['author'])
        follow = next((v for v in series[x['series']] if v['period'] == x['review']), None)
        v = follow['value'] if follow else None
        x.update(actual=v, outcome=verdict(v,x['target'],x['goal']), evidence=follow)
        actions.append(x)
    return dict(series=list(series.values()), actions=actions,
                events=[dict(r) for r in db.execute('SELECT * FROM events ORDER BY id DESC')
                        if r['dept'] in allowed][:100])


def handle(db, path, data, org, user):
    allowed = scope(org,user)
    actor = user['email']
    lead = user['role'] in ('Owner','Administrator','Executive','Department Head')
    if path == '/ledger':
        return dict(ledger(db,allowed), lead=lead, allowed=allowed)
    if path == '/complete':
        db.execute('BEGIN IMMEDIATE')
        r = db.execute('SELECT * FROM actions WHERE id=?',(data['id'],)).fetchone()
        check(r and r['dept'] in allowed, 'denied')
        x = json.loads(r['body'])
        check(lead, 'denied')
        if not x['done']:
            x['done'] = True
            db.execute('UPDATE actions SET body=? WHERE id=?',(json.dumps(x),r['id']))
            record(db,r['dept'],actor,'complete',r['id'])
        return {}
    check(lead,'denied')
    if path in ('/preview','/import'):
        return import_rows(db,data,allowed,actor,path=='/import')
    check(path == '/decision')
    db.execute('BEGIN IMMEDIATE')
    r = db.execute('SELECT * FROM observations WHERE id=?',(data['id'],)).fetchone()
    check(r and r['dept'] in allowed,'denied')
    src = json.loads(r['body'])
    check(src['value'] is not None and src['target'] is not None,'target')
    check(src['period'] < day(data['review']) and src['period'] <= day(data['due']) <= data['review'])
    check(all(isinstance(data[k],str) and 0<len(data[k].strip())<=limit
              for k,limit in [('task',400),('owner',80),('request',100)]))
    x = dict(src, task=data['task'].strip(), owner=data['owner'].strip(), done=False,
             review=data['review'], due=data['due'])
    res = db.execute('INSERT OR IGNORE INTO actions(dept,request,author,body) VALUES(?,?,?,?)',
                     (r['dept'], data['request'], actor, json.dumps(x)))
    if res.rowcount:
        record(db,r['dept'],actor,'decision',res.lastrowid)
    return {}


def demo(db, week):
    # Only called with a separate in-memory database.
    demo_data = [
        ('Sales','Revenue','USD',120000,'up',[90500,98600,96400,101200,99500,110500,108000,115000,113600,118900,116000,128400]),
        ('Growth','New leads','leads',400,'up',[287,329,301,345,316,385,370,394,365,442,461,428]),
        ('Support','First response','min',15,'down',[25,24,20,23,17,21,19,17,18,21,18,14]),
        ('Sales','New deals','deals',48,'up',[33,35,39,37,42,38,47,45,50,48,45,43])]
    org = dict(departments=['Sales','Growth','Support'])
    user = dict(email='demo@example.org',role='Owner')
    start = date(2026,10,5)
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(FIELDS)
    for i in range(week):
        for d,m,u,t,g,values in demo_data:
            writer.writerow([d,'Central',m,u,start+timedelta(days=i*7),values[i],t,g])
    handle(db,'/import',dict(csv=buf.getvalue(),file='central.csv'),org,user)
    db.commit()
    for i,(task,owner) in enumerate([('Review follow-up on leads','Alex Reed'),
                                    ('Adjust support coverage','Maya Patel'),
                                    ('Refresh campaign targeting','Kai Chen')]):
        handle(db,'/decision',dict(id=44-i,request=str(i),task=task,owner=owner,
                                   due='2026-12-18',review='2026-12-21'),org,user)
        db.commit()
    for i in [2,3]:
        handle(db,'/complete',dict(id=i),org,user)
        db.commit()
    return dict(ledger(db,org['departments']),lead=False,allowed=org['departments'])
