"""Account protection, department ownership and operator controls."""
import hashlib
import json
import secrets
import time

import pyotp

import pilot

SCHEMA = """
CREATE TABLE IF NOT EXISTS devices(token TEXT PRIMARY KEY, label TEXT);
CREATE TRIGGER IF NOT EXISTS cleanup_device AFTER DELETE ON sessions
 BEGIN DELETE FROM devices WHERE token=OLD.token; END;
CREATE TABLE IF NOT EXISTS factors(email TEXT PRIMARY KEY, secret TEXT, pending TEXT,
 pending_until INTEGER, last_step INTEGER, recovery TEXT);
CREATE TABLE IF NOT EXISTS attempts(email TEXT, stamp INTEGER);
CREATE INDEX IF NOT EXISTS attempts_time ON attempts(stamp);
CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY, actor TEXT, action TEXT, target TEXT,
 created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS units(name TEXT PRIMARY KEY, parent TEXT, lead TEXT UNIQUE,
 local_only INTEGER DEFAULT 0);
"""
PATHS = ('/security','/sessions-end','/factor-start','/factor-enable','/factor-disable',
         '/recovery-key','/department','/member','/retention')
SENSITIVE = ('/login','/recover','/factor-start','/factor-enable','/factor-disable','/recovery-key')


def require(ok, msg='denied'):
    if not ok:
        raise ValueError(msg)


def record(db,email,action,target=''):
    db.execute('INSERT INTO audit(actor,action,target) VALUES(?,?,?)',(email,action,target))


def guard(db,email):
    # Commit the attempt before credential verification, even when verification fails.
    now = int(time.time())
    with db:
        db.execute('DELETE FROM attempts WHERE stamp<?',(now-600,))
        require(db.execute('SELECT count(*) FROM attempts WHERE email=?',(email,)).fetchone()[0]<6,'slowdown')
        db.execute('INSERT INTO attempts VALUES(?,?)',(email,now))


def verified(db,email,action):
    db.execute('DELETE FROM attempts WHERE email=?',(email,))
    record(db,email,action)


def factor(db,email):
    return db.execute('SELECT * FROM factors WHERE email=?',(email,)).fetchone()


def step(secret,code):
    current = int(time.time())//30
    require(isinstance(code,str) and code.isascii() and len(code)==6 and
            pyotp.TOTP(secret).verify(code,for_time=current*30),'credentials')
    return current


def check_otp(db,email,data):
    f = factor(db,email)
    if f and f['secret']:
        value = step(f['secret'],data.get('otp'))
        require(db.execute("""UPDATE factors SET last_step=? WHERE email=? AND secret=?
                AND (last_step IS NULL OR last_step<?)""",(value,email,f['secret'],value)).rowcount,'credentials')


def recovery_digest(key):
    return hashlib.sha256(key.encode()).hexdigest()


def recover(db,email,data,password):
    with_check = factor(db,email)
    key = data.get('recovery')
    require(with_check and with_check['recovery'] and isinstance(key,str) and
            secrets.compare_digest(with_check['recovery'],recovery_digest(key)),'credentials')
    check_otp(db,email,data)
    require(db.execute('UPDATE factors SET recovery=NULL WHERE email=? AND recovery=?',
                       (email,with_check['recovery'])).rowcount,'credentials')
    salt = secrets.token_bytes(16)
    db.execute('UPDATE people SET salt=?,verifier=? WHERE email=?',(salt,password(data['password'],salt),email))
    db.execute('DELETE FROM sessions WHERE email=?',(email,))
    verified(db,email,'password-reset')
    return dict(cookie='')


def structure(db,org):
    rows = {r['name']:dict(r) for r in db.execute('SELECT * FROM units')}
    return [dict(rows.get(d,dict(name=d,parent=None,lead=None,local_only=0)),
                 agent=org.get('leadAgents',{}).get(d)) for d in org['departments']]


def restricted(db,dept):
    return bool(db.execute('SELECT 1 FROM units WHERE name=? AND local_only=1',(dept,)).fetchone())


def change(db,path,data,user,field):
    require(user['role']=='Owner')
    db.execute('BEGIN IMMEDIATE')
    org = json.loads(db.execute('SELECT body FROM org').fetchone()[0])
    depts = org['departments']
    if path=='/department':
        name = field(data,'name',60)
        parent,lead = data.get('parent') or None,data.get('lead') or None
        local = data.get('local',False)
        require(type(local) is bool and (not parent or parent in depts),'invalid')
        if name not in depts:
            require(len(depts)<64 and name.casefold() not in {d.casefold() for d in depts},'exists')
            depts.append(name)
        parents = {r['name']:r['parent'] for r in structure(db,org)}
        cursor = parent
        while cursor:
            require(cursor!=name,'cycle')
            cursor = parents[cursor]
        if lead:
            require(db.execute("""SELECT 1 FROM people WHERE email=? AND dept=? AND role='Department Head'
                AND email NOT IN (SELECT email FROM suspended)""",(lead,name)).fetchone(),'invalid')
        agent = data.get('agent')
        require(not agent or any(a['name']==agent and a['dept']==name for a in org['agents']),'invalid')
        org.setdefault('leadAgents',{})[name] = agent
        db.execute('INSERT OR REPLACE INTO units(name,parent,lead,local_only) VALUES(?,?,?,?)',
                   (name,parent,lead,local))
        target = name
    elif path=='/member':
        target = field(data,'email',254).lower()
        dept,role = data['dept'],data['role']
        require(role in org['roles'] and role!='Owner' and dept in depts)
        require(db.execute("""UPDATE people SET dept=?,role=? WHERE email=? AND role!='Owner'""",
                           (dept,role,target)).rowcount)
        db.execute("UPDATE units SET lead=NULL WHERE lead=? AND (name!=? OR ?!='Department Head')",
                   (target,dept,role))
        db.execute('DELETE FROM sessions WHERE email=?',(target,))
        target += ' → '+dept+' / '+role
    else:
        days = data.get('days')
        require(type(days) is int and days in (0,30,90,365),'invalid')
        org['retention'] = days
        target = str(days)
    db.execute('UPDATE org SET body=?',(json.dumps(org),))
    record(db,user['email'],path[1:],target)
    return {}


def handle(db,path,data,user,token,password,field):
    email = user['email']
    if path in ('/department','/member','/retention'):
        return change(db,path,data,user,field)
    if path=='/security':
        f = factor(db,email)
        sessions = [dict(id=r['rowid'],device=r['label'],expires=r['expires'],current=r['token']==token)
                    for r in db.execute('SELECT sessions.rowid,token,expires,label FROM sessions LEFT JOIN devices USING(token) WHERE email=? AND expires>? ORDER BY expires DESC',
                                        (email,time.time()))]
        events = [dict(r) for r in db.execute("""SELECT actor,action,target,created FROM audit
                  WHERE ? OR actor=? ORDER BY id DESC LIMIT 100""",(user['role']=='Owner',email))]
        checks = {}
        if user['role']=='Owner':
            checks = pilot.checks()
            checks['mfa'] = bool(json.loads(db.execute('SELECT body FROM org').fetchone()[0]).get('requireMFA'))
            checks['enrolled'] = not db.execute('''SELECT 1 FROM people p LEFT JOIN factors f ON p.email=f.email
                    WHERE f.secret IS NULL AND p.email NOT IN (SELECT email FROM suspended) LIMIT 1''').fetchone()
        return dict(checks=checks,enabled=bool(f and f['secret']),recovery=bool(f and f['recovery']),sessions=sessions,events=events)
    if path=='/sessions-end':
        require(db.execute('DELETE FROM sessions WHERE email=? AND rowid=? AND token!=?',
                           (email,data['id'],token)).rowcount,'changed')
        record(db,email,'revoke-session')
        return {}
    guard(db,email)
    require(secrets.compare_digest(password(data['password'],user['salt']),user['verifier']),'credentials')
    db.execute('BEGIN IMMEDIATE')
    require(db.execute('SELECT 1 FROM sessions WHERE email=? AND token=?',(email,token)).fetchone())
    db.execute('INSERT OR IGNORE INTO factors(email) VALUES(?)',(email,))
    check_otp(db,email,data)
    f = factor(db,email)
    response = {}
    if path=='/factor-start':
        require(not f['secret'])
        secret = pyotp.random_base32()
        db.execute('UPDATE factors SET pending=?,pending_until=? WHERE email=?',(secret,time.time()+600,email))
        response['secret'] = secret
    elif path=='/factor-enable':
        require(not f['secret'] and f['pending'] and f['pending_until']>time.time(),'changed')
        current = step(f['pending'],data.get('otp'))
        db.execute('UPDATE factors SET secret=pending,pending=NULL,last_step=? WHERE email=?',(current,email))
    elif path=='/factor-disable':
        require(f['secret'])
        db.execute('UPDATE factors SET secret=NULL,pending=NULL,last_step=NULL WHERE email=?',(email,))
    else:
        key = secrets.token_urlsafe(32)
        db.execute('UPDATE factors SET recovery=? WHERE email=?',(recovery_digest(key),email))
        response['key'] = key
    if path!='/factor-start':
        db.execute('DELETE FROM sessions WHERE email=? AND token!=?',(email,token))
    verified(db,email,path[1:])
    return response
