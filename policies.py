"""Department and account restrictions, applied together before model calls."""
import json

import control
import gateway
import governance

SCHEMA = """
CREATE TABLE IF NOT EXISTS model_policy(
 scope TEXT, subject TEXT, routes TEXT, cap REAL, PRIMARY KEY(scope,subject));
CREATE TABLE IF NOT EXISTS department_spend(
 seq INTEGER PRIMARY KEY, dept TEXT, created TEXT, usd REAL);
CREATE INDEX IF NOT EXISTS dept_month ON department_spend(dept,created);
CREATE TRIGGER IF NOT EXISTS bill_department AFTER INSERT ON ai_usage
 BEGIN INSERT INTO department_spend(dept,created,usd)
 SELECT dept,NEW.created,NEW.usd FROM people WHERE email=NEW.actor; END;
"""


def save(db,user,data):
    if user['role']!='Owner':
        raise ValueError('denied')
    db.execute('BEGIN IMMEDIATE')
    org = json.loads(db.execute('SELECT body FROM org').fetchone()[0])
    scope,subject,names = data['scope'],data['subject'],data['routes']
    if scope=='dept' and subject in org['departments']:
        cap = control.amount(data['cap']) if data.get('cap','')!='' else None
    elif scope=='email' and db.execute('SELECT 1 FROM people WHERE email=?',(subject,)).fetchone():
        cap = None
    else:
        raise ValueError('invalid')
    if names is not None and (not isinstance(names,list) or not set(names)<=gateway.catalog(org).keys()):
        raise ValueError('invalid')
    db.execute('INSERT OR REPLACE INTO model_policy VALUES(?,?,?,?)',
               (scope,subject,json.dumps(names),cap))
    governance.record(db,user['email'],'model-policy',scope+' '+subject)
    return {}


def overview(db):
    policies = [dict(r) for r in db.execute('SELECT * FROM model_policy')]
    for item in policies:
        item['routes'] = json.loads(item['routes'])
    spend = [dict(r) for r in db.execute("""SELECT dept,sum(usd) AS total,count(*)-count(usd) AS unknown
        FROM department_spend WHERE created>=datetime('now','start of month') GROUP BY dept""")]
    return dict(policies=policies,spend=spend)


def allowed(db,dept,email,routes):
    result = dict(routes)
    for row in db.execute("""SELECT routes FROM model_policy WHERE
            (scope='dept' AND subject=?) OR (scope='email' AND subject=?)""",(dept,email)):
        names = json.loads(row[0])
        if names is not None:
            result = {k:v for k,v in result.items() if k in names}
    if governance.restricted(db,dept):
        result = {k:v for k,v in result.items() if v['provider']=='Ollama'}
    return result


def check_department(db,dept,route):
    if not route or not isinstance(route,dict) or not route.get('name') or not allowed(db,dept,None,{route['name']:route}):
        raise ValueError('localonly' if governance.restricted(db,dept) else 'denied')


def budget(db,email,routes):
    row = db.execute("""SELECT cap,COALESCE((SELECT SUM(usd) FROM department_spend
        WHERE dept=p.dept AND created>=datetime('now','start of month')),0)
        FROM people p JOIN model_policy ON subject=p.dept AND scope='dept'
        WHERE p.email=? AND cap IS NOT NULL""",(email,)).fetchone()
    if row:
        if row[1]>=row[0]:
            raise ValueError('budget')
        if any('inputRate' not in r or 'outputRate' not in r for r in routes):
            raise ValueError('unpriced')
