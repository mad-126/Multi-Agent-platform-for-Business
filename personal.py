"""Personal assistants and monthly usage controls for one local workspace."""
import math
import threading
from contextlib import contextmanager

SCHEMA = """
CREATE TABLE IF NOT EXISTS personal_agents(
 id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL, name TEXT NOT NULL,
 instruction TEXT NOT NULL, route TEXT NOT NULL, UNIQUE(email,name));
CREATE TABLE IF NOT EXISTS personal_turns(
 id INTEGER PRIMARY KEY, agent INTEGER NOT NULL, prompt TEXT, answer TEXT,
 created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS turns_agent ON personal_turns(agent,id);
CREATE TABLE IF NOT EXISTS budgets(email TEXT PRIMARY KEY, usd REAL NOT NULL);
CREATE INDEX IF NOT EXISTS usage_month ON ai_usage(actor,created);
"""

# The bundled server runs one process. Keep a second task from starting
# before the first task's usage has committed, without locking other accounts.
_active = set()
_guard = threading.Lock()


@contextmanager
def account_lock(email):
    with _guard:
        if email in _active:
            raise ValueError('running')
        _active.add(email)
    try:
        yield
    finally:
        with _guard:
            _active.remove(email)


def budgets(db, user):
    owner = user['role'] == 'Owner'
    return [dict(row) for row in db.execute("""
        SELECT p.email, b.usd AS cap, COALESCE(SUM(a.usd),0) AS spent,
               COUNT(a.actor)-COUNT(a.usd) AS unknown
        FROM people p LEFT JOIN budgets b ON p.email=b.email
        LEFT JOIN ai_usage a ON a.actor=p.email AND a.created>=datetime('now','start of month')
        WHERE ? OR p.email=? GROUP BY p.email ORDER BY p.email
        """, (owner, user['email']))]


def set_budget(db, email, value):
    if not db.execute('SELECT 1 FROM people WHERE email=?', (email,)).fetchone():
        raise ValueError('invalid')
    if value == '':
        db.execute('DELETE FROM budgets WHERE email=?', (email,))
        return
    if not isinstance(value, str) or len(value) > 24:
        raise ValueError('invalid')
    amount = float(value)
    if not math.isfinite(amount) or not 0 <= amount <= 1e6:
        raise ValueError('invalid')
    db.execute('INSERT OR REPLACE INTO budgets VALUES(?,?)', (email, amount))


def authorize(db, email, routes):
    row = db.execute("""SELECT usd, COALESCE((SELECT SUM(usd) FROM ai_usage
        WHERE actor=? AND created>=datetime('now','start of month')),0)
        FROM budgets WHERE email=?""", (email, email)).fetchone()
    if row:
        if row[1] >= row[0]:
            raise ValueError('budget')
        if any('inputRate' not in r or 'outputRate' not in r for r in routes):
            raise ValueError('unpriced')


def agents(db, email):
    return [dict(row) for row in db.execute(
        'SELECT id,name,instruction,route FROM personal_agents WHERE email=? ORDER BY id', (email,))]


def handle(db, path, data, meter, field):
    email = meter.actor
    if path == '/personal':
        db.execute('BEGIN IMMEDIATE')
        route = field(data, 'route')
        if route not in meter.routes:
            raise ValueError('changed')
        values = (field(data,'name',60), field(data,'instruction',2000), route, email)
        if data.get('id') is not None:
            row = db.execute('UPDATE personal_agents SET name=?,instruction=?,route=? WHERE email=? AND id=?',
                             (*values, data['id']))
            if not row.rowcount:
                raise ValueError('denied')
            return dict(id=data['id'])
        if len(agents(db,email)) >= 12:
            raise ValueError('invalid')
        row = db.execute('INSERT INTO personal_agents(name,instruction,route,email) VALUES(?,?,?,?)', values)
        return dict(id=row.lastrowid)

    agent = db.execute('SELECT * FROM personal_agents WHERE id=? AND email=?',
                       (data['id'], email)).fetchone()
    if not agent:
        raise ValueError('denied')
    turns = [dict(t) for t in db.execute(
        'SELECT id,prompt,answer,created FROM personal_turns WHERE agent=? ORDER BY id DESC LIMIT 20',
        (agent['id'],))][::-1]
    if path == '/thread':
        return dict(turns=turns)
    if path == '/clear':
        db.execute('DELETE FROM personal_turns WHERE agent=?', (agent['id'],))
        return {}
    route = meter.routes.get(agent['route'])
    if not route or data.get('route') != route or data.get('approved') is not True:
        raise ValueError('changed')
    authorize(db,email,[route])
    prompt = field(data,'prompt',3000)
    payload = dict(task=prompt)
    if data.get('context') is True:
        recent = turns[-3:]
        if data.get('turns') != [t['id'] for t in recent]:
            raise ValueError('changed')
        payload['history'] = [dict(question=t['prompt'],answer=t['answer']) for t in recent]
    try:
        answer = meter.call('personal','',agent['route'],agent['instruction'],payload,data.get('lang'))
    except Exception:
        meter.flush(db)
        return dict(error='failed')
    meter.flush(db)
    db.execute('INSERT INTO personal_turns(agent,prompt,answer) VALUES(?,?,?)',
               (agent['id'],prompt,answer))
    return dict(ok=True)
