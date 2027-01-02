"""Read-only, source-linked briefings plus review checkpoints and reminders."""
from datetime import UTC, datetime, timedelta

import governance
import operations

SCHEMA = """
CREATE TABLE IF NOT EXISTS reminders(
 assignment INTEGER PRIMARY KEY, actor TEXT, revision INTEGER, stamp TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS checkpoints(
 mission INTEGER PRIMARY KEY, observation INTEGER, review TEXT);
"""
PATHS = ('/remind','/checkpoint','/briefing')


def require(value):
    if not value:
        raise ValueError('denied')


def notices(db,email):
    return [dict(r) for r in db.execute("""SELECT a.id,m.due,r.stamp,a.state
        FROM assignments a JOIN missions m ON a.mission=m.id
        LEFT JOIN reminders r ON r.assignment=a.id AND r.actor=a.actor AND r.revision=a.revision
        WHERE a.actor=? AND a.state NOT IN ('accepted','review') AND
        (r.stamp IS NOT NULL OR m.due<=date('now','+1 day') OR a.state='returned')
        ORDER BY m.due,a.id""",(email,))]


def handle(db,user,org,path,data):
    owner = user['role']=='Owner'
    if path=='/briefing':
        require(owner or user['role']=='Department Head')
        return summary(db,user,org,data.get('days',1))
    require(owner)
    db.execute('BEGIN IMMEDIATE')
    if path=='/remind':
        row = db.execute("""SELECT * FROM assignments WHERE id=? AND revision=?
            AND state IN ('assigned','working','returned')""",(data['id'],data['revision'])).fetchone()
        require(row)
        db.execute('INSERT OR REPLACE INTO reminders(assignment,actor,revision) VALUES(?,?,?)',
                   (row['id'],row['actor'],row['revision']))
        governance.record(db,user['email'],'remind',str(row['id']))
    else:
        mid = data['mission']
        require(db.execute('SELECT 1 FROM missions WHERE id=?',(mid,)).fetchone())
        point = db.execute('SELECT period FROM observations WHERE id=?',(data['id'],)).fetchone()
        require(point and point['period']<operations.day(data['review']))
        db.execute('INSERT OR REPLACE INTO checkpoints VALUES(?,?,?)',(mid,data['id'],data['review']))
        governance.record(db,user['email'],'checkpoint',str(mid))
    return {}


def summary(db,user,org,days):
    require(type(days) is int and days in (1,7))
    owner = user['role']=='Owner'
    today = datetime.now(UTC).date()
    since = (today-timedelta(days=days-1)).isoformat()
    tasks = [dict(r) for r in db.execute("""SELECT a.id,a.mission,a.state,a.updated,p.name,m.due
        FROM assignments a JOIN missions m ON m.id=a.mission JOIN people p ON p.email=a.actor
        WHERE (? OR p.dept=?) AND (a.state!='accepted' OR a.updated>=?) ORDER BY m.due,a.id""",
        (owner,user['dept'],since))]
    usage = None
    if owner:
        usage = dict(db.execute("""SELECT count(*) calls,count(DISTINCT actor) users,
            count(*)-count(usd) unknown,coalesce(sum(usd),0) usd,sum(1-ok) errors
            FROM ai_usage WHERE created>=?""",(since,)).fetchone())
    series = operations.ledger(db,operations.scope(org,user))['series']
    latest = [s[-1] for s in series]
    outcomes = []
    if owner:
        points = {p['id']:(p,rows) for rows in series for p in rows}
        for r in db.execute('SELECT * FROM checkpoints'):
            base,rows = points[r['observation']]
            follow = next((p for p in rows if p['period']==r['review']),None)
            status = operations.verdict(follow['value'] if follow else None,base['target'],base['goal'])
            outcomes.append(dict(r,base=base,follow=follow,status=status))
    return dict(since=since,today=today.isoformat(),tasks=tasks,usage=usage,latest=latest,outcomes=outcomes)
