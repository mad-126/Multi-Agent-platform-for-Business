"""Local YRVAL OS workspace, one organization per installation."""
import hashlib
import json
import os
import re
import secrets
import sqlite3
import ssl
import time
from contextlib import ExitStack, closing
from http.cookies import SimpleCookie

import sqlcipher3

import briefing
import control
import conversations
import coordination
import gateway
import governance
import knowledge
import maintenance
import operations as ops
import personal
import pilot
import policies
import server as core

DB = core.DB.parent / 'yrval.sqlite'
ROLES = {'Owner': ['run', 'manage', 'invite', 'settings'],
         'Administrator': ['run', 'manage', 'invite'],
         'Executive': ['run', 'manage'], 'Department Head': ['run'],
         'Employee': ['run'], 'Guest': []}
DEFAULT_URL = core.ENDPOINT or 'https://api.openai.com/v1/chat/completions'


def require(ok, code='invalid'):
    if not ok:
        raise ValueError(code)


def field(obj, name, limit=80):
    val = obj.get(name)
    require(isinstance(val, str) and 0 < len(val.strip()) <= limit)
    return val.strip()


def address(data):
    email = field(data, 'email', 254).lower()
    require(re.fullmatch(r'[^@\s]+@[^@\s]+\.[^@\s]+', email), 'email')
    return email


def digest(raw):
    return hashlib.sha256(raw.encode()).hexdigest()


def password(value, salt):
    require(isinstance(value, str) and 12 <= len(value) <= 256, 'password')
    return hashlib.scrypt(value.encode(), salt=salt, n=32768, r=8, p=3, maxmem=67108864)


def connect():
    DB.parent.mkdir(exist_ok=True)
    db = pilot.connect(DB, timeout=10)
    db.row_factory = sqlcipher3.Row if pilot.encrypted() else sqlite3.Row
    # Commit schema creation once, even on a slow container volume.
    schema = """
    CREATE TABLE IF NOT EXISTS org(id INTEGER PRIMARY KEY CHECK(id=1), body TEXT);
    CREATE TABLE IF NOT EXISTS people(email TEXT PRIMARY KEY, name TEXT, role TEXT, dept TEXT,
        salt BLOB, verifier BLOB);
    CREATE TABLE IF NOT EXISTS tickets(token TEXT PRIMARY KEY, email TEXT UNIQUE, role TEXT,
        dept TEXT, expires INTEGER);
    CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, email TEXT, expires INTEGER);
    CREATE TABLE IF NOT EXISTS suspended(email TEXT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS access_events(
        id INTEGER PRIMARY KEY, actor TEXT NOT NULL, target TEXT NOT NULL,
        suspended INTEGER NOT NULL, created TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS reports(id INTEGER PRIMARY KEY, email TEXT, body TEXT);
    """
    schema += ops.SCHEMA + gateway.SCHEMA + personal.SCHEMA + coordination.SCHEMA + knowledge.SCHEMA + control.SCHEMA
    schema += governance.SCHEMA + conversations.SCHEMA + policies.SCHEMA + briefing.SCHEMA
    try:
        db.executescript('BEGIN;\n' + schema + '\nCOMMIT;')
    except (sqlite3.Error, sqlcipher3.Error):
        db.close()
        raise
    return db


def auth(db, token):
    return db.execute('SELECT p.* FROM people p JOIN sessions s ON p.email=s.email '
                      'WHERE s.token=? AND s.expires>? AND p.email NOT IN (SELECT email FROM suspended)',
                      (digest(token), time.time())).fetchone()


def change_access(db, user, data):
    require(user['role']=='Owner','denied')
    email = address(data)
    suspend = data.get('suspended')
    require(isinstance(suspend,bool))
    db.execute('BEGIN IMMEDIATE')
    require(db.execute("SELECT 1 FROM people WHERE email=? AND role!='Owner'",(email,)).fetchone(),'denied')
    sql = 'INSERT OR IGNORE INTO suspended VALUES(?)' if suspend else 'DELETE FROM suspended WHERE email=?'
    if db.execute(sql,(email,)).rowcount:
        governance.record(db,user['email'],'suspend' if suspend else 'restore',email)
        if suspend:
            db.execute('UPDATE units SET lead=NULL WHERE lead=?',(email,))
        db.execute('DELETE FROM sessions WHERE email=?',(email,))
        db.execute('INSERT INTO access_events(actor,target,suspended) VALUES(?,?,?)',
                   (user['email'],email,suspend))
    return {}


def invite(db, data, org, owner):
    email = address(data)
    dept, role = data['dept'], data['role']
    require(dept in org['departments'] and role in org['roles'] and role != 'Owner')
    require(owner or role in ('Guest', 'Employee'), 'denied')
    require(not db.execute('SELECT 1 FROM people WHERE email=?', (email,)).fetchone(), 'exists')
    token = secrets.token_urlsafe(32)
    db.execute('INSERT OR REPLACE INTO tickets VALUES(?,?,?,?,?)',
               (digest(token), email, role, dept, time.time()+172800))
    return token


def provider(data):
    model = data.get('model', '').strip()
    require(len(model) <= 120)
    return model


def agent(data, org):
    dept = data.get('dept')
    require(dept in org['departments'])
    route = data.get('route', 'Default')
    require(route == 'Default' or route in gateway.catalog(org))
    return dict(name=field(data, 'name', 60), dept=dept, route=route, instruction=field(data, 'instruction', 2000))


def dispatch(db, path, data, cookie,emit=None,device=''):
    row = db.execute('SELECT body FROM org').fetchone()
    org = json.loads(row[0]) if row else None
    user = auth(db, cookie)
    now = time.time()
    if user and org.get('requireMFA'):
        factor = governance.factor(db,user['email'])
        if not (factor and factor['secret']):
            if path=='/state':
                return dict(setup=False,enroll=True)
            require(path in ('/logout','/factor-start','/factor-enable'),'enroll')
        require(path!='/factor-disable','denied')
    if path == '/demo':
        with closing(sqlite3.connect(':memory:')) as demo:
            demo.row_factory = sqlite3.Row
            demo.executescript(ops.SCHEMA)
            return ops.demo(demo,11 if data.get('week')==11 else 12)
    if path == '/state':
        result = dict(setup=not org,setupLocked=bool(os.getenv("YRVAL_SETUP_TOKEN")))
        if not org:
            result.update(endpoint=DEFAULT_URL,defaultModel=core.MODEL)
        if not user:
            return result
        result.update(endpoint=DEFAULT_URL,defaultModel=core.MODEL)
        email = user['email']
        perms = org['roles'][user['role']]
        result.update(personal=personal.agents(db,email) if 'run' in perms else [],
                      budgets=personal.budgets(db,user),
                      providers={name: pair[0] for name,pair in gateway.connections(DEFAULT_URL).items()})
        result.update(org, **gateway.stats(db,user), localEndpoint=gateway.LOCAL, me={k: user[k] for k in ('email','name','role','dept')},
                      perms=perms, keyed=bool(core.KEY), history=[json.loads(r[0]) for r in
                      db.execute('SELECT body FROM reports WHERE email=? ORDER BY id DESC LIMIT 20',(email,))])
        allowed = ops.scope(org,user)
        result['agents'] = [a for a in org['agents'] if a['dept'] in allowed]
        result['departments'] = allowed
        result['notices'] = briefing.notices(db,email) if 'run' in perms else []
        result['localOnly'] = governance.restricted(db,user['dept'])
        if result['localOnly']:
            result['providers'] = {'Ollama':gateway.LOCAL}
            result['routes'] = [r for r in org.get('routes',[]) if r['provider']=='Ollama']
            result['model'] = ''
        permitted = policies.allowed(db,user['dept'],email,gateway.catalog(org))
        result['routes'] = [r for r in org.get('routes',[]) if r['name'] in permitted]
        if 'Default' not in permitted:
            result['model'] = ''
        result['unit'] = next((r for r in governance.structure(db,org) if r['name']==user['dept']),None)
        result.pop('leadAgents',None)
        if user['role']=='Owner':
            result.update(policies.overview(db),allRoutes=list(gateway.catalog(org)))
            result['units'] = governance.structure(db,org)
            result['suspended'] = [r[0] for r in db.execute('SELECT email FROM suspended')]
            result['accessEvents'] = [dict(r) for r in db.execute(
                'SELECT actor,target,suspended,created FROM access_events ORDER BY id DESC LIMIT 50')]
        if 'invite' in perms:
            result['people'] = [dict(r) for r in db.execute('SELECT name,email,role,dept FROM people') if r['dept'] in allowed]
            result['pending'] = [dict(r) for r in db.execute(
                'SELECT email,role,dept FROM tickets WHERE expires>?',(now,)) if r['dept'] in allowed]
        if 'manage' not in perms:
            result['agents'] = [{k:v for k,v in a.items() if k != 'instruction'} for a in result['agents']]
        return result
    if path == '/logout':
        if user:
            governance.record(db,user['email'],'logout')
        db.execute('DELETE FROM sessions WHERE token=?',(digest(cookie),))
        return {'cookie':''}
    if path=='/recover':
        email = address(data)
        governance.guard(db,email)
        db.execute('BEGIN IMMEDIATE')
        return governance.recover(db,email,data,password)
    if path in ('/setup','/join','/login'):
        email = address(data)
        ticket = None
        if path == '/login':
            governance.guard(db,email)
            person = db.execute('SELECT * FROM people WHERE email=?',(email,)).fetchone()
            proof = password(data['password'], person['salt'] if person else bytes(16))
            require(person and secrets.compare_digest(proof, person['verifier']), 'credentials')
            db.execute('BEGIN IMMEDIATE')
            require(db.execute('SELECT 1 FROM people WHERE email=? AND verifier=?',(email,proof)).fetchone(),'credentials')
            governance.check_otp(db,email,data)
        else:
            name = field(data,'name')
            if path == '/setup':
                require(not org, 'exists')
                pilot.check_token(data)
                departments = data['departments']
                require(isinstance(departments,list) and 1 <= len(departments) <= 8 and
                        len(set(departments)) == len(departments) and
                        all(isinstance(d,str) and 0 < len(d.strip()) <= 60 for d in departments),'departments')
                logo = data.get('logo','')
                require(not logo or re.fullmatch(r'data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]{1,140000}',logo),'logo')
                org = dict(company=field(data,'company'), departments=departments, logo=logo,
                           model=provider(data), roles=ROLES)
                org['agents'] = [agent(a,org) for a in data['agents']]
                require(1 <= len(org['agents']) <= 8 and len(set(a['name'] for a in org['agents']))==len(org['agents']))
                db.execute('INSERT INTO org VALUES(1,?)',(json.dumps(org),))
                role,dept = 'Owner', departments[0]
            else:
                token = digest(field(data,'token'))
                link = db.execute('SELECT * FROM tickets WHERE token=? AND email=? AND expires>?',
                                  (token,email,now)).fetchone()
                require(link,'ticket')
                role,dept = link['role'],link['dept']
                require(db.execute('DELETE FROM tickets WHERE token=?',(token,)).rowcount,'ticket')
            salt = os.urandom(16)
            db.execute('INSERT INTO people VALUES(?,?,?,?,?,?)',
                       (email,name,role,dept,salt,password(data['password'],salt)))
            if path == '/setup':
                if data.get('invite'):
                    ticket = invite(db,data['invite'],org,True)
                if not pilot.encrypted() and core.DB.exists():
                    for report in core.history():
                        db.execute('INSERT INTO reports(email,body) VALUES(?,?)',(email,json.dumps(report)))
        sid = secrets.token_urlsafe(32)
        db.execute('DELETE FROM sessions WHERE expires<=?',(now,))
        require(not db.execute('SELECT 1 FROM suspended WHERE email=?',(email,)).fetchone(),'credentials')
        db.execute('INSERT INTO sessions VALUES(?,?,?)',(digest(sid),email,now+43200))
        db.execute('INSERT INTO devices VALUES(?,?)',(digest(sid),device[:160]))
        governance.verified(db,email,path[1:])
        return dict(cookie=sid,ticket=ticket)
    require(user,'credentials')
    perms = org['roles'][user['role']]
    owner = user['role']=='Owner'
    allowed = ops.scope(org,user)
    if path in governance.PATHS:
        return governance.handle(db,path,data,user,digest(cookie),password,field)
    if path in briefing.PATHS:
        return briefing.handle(db,user,org,path,data)
    if path=='/issue-agent':
        require(owner,'denied')
        db.execute('BEGIN IMMEDIATE')
        member = db.execute('SELECT * FROM people WHERE email=? AND email NOT IN (SELECT email FROM suspended)',
                            (address(data),)).fetchone()
        org = json.loads(db.execute('SELECT body FROM org').fetchone()[0])
        require(member and 'run' in org['roles'][member['role']],'denied')
        target = gateway.Meter(org,member,DEFAULT_URL)
        target.routes = policies.allowed(db,member['dept'],member['email'],target.routes)
        require('id' not in data,'denied')
        personal.handle(db,'/personal',data,target,field)
        governance.record(db,user['email'],'issue-agent',member['email'])
        return {}
    if path=='/model-policy':
        return policies.save(db,user,data)
    if path=='/mfa-policy':
        require(user['role'] in ('Owner','Administrator'),'denied')
        enabled = data.get('enabled')
        require(type(enabled) is bool and (owner or enabled),'denied')
        db.execute('BEGIN IMMEDIATE')
        org = json.loads(db.execute('SELECT body FROM org').fetchone()[0])
        f = governance.factor(db,user['email'])
        require(not enabled or (f and f['secret']),'enroll')
        org['requireMFA'] = enabled
        db.execute('UPDATE org SET body=?',(json.dumps(org),))
        governance.record(db,user['email'],'mfa-policy',str(enabled))
        return {}
    if path == '/access':
        return change_access(db,user,data)
    if path in ('/activity','/agent-limit'):
        require(owner,'denied')
        db.execute('BEGIN' if path=='/activity' else 'BEGIN IMMEDIATE')
        org = json.loads(db.execute('SELECT body FROM org').fetchone()[0])
        if path=='/activity':
            return control.report(db,org,data.get('days',1))
        control.set_limit(db,org,data.get('unit'),data.get('cap'))
        governance.record(db,user['email'],'agent-limit',data['unit'])
        return {}
    if path == '/budget':
        require(owner,'denied')
        personal.set_budget(db,address(data),data['cap'])
        governance.record(db,user['email'],'budget',address(data))
        return {}
    if path == '/invite':
        require(data['dept'] in allowed,'denied')
        require('invite' in perms,'denied')
        ticket = invite(db,data,org,owner)
        governance.record(db,user['email'],'invite',address(data))
        return dict(ticket=ticket)
    if path == '/revoke':
        require('invite' in perms,'denied')
        governance.record(db,user['email'],'revoke-invite',address(data))
        db.executemany('DELETE FROM tickets WHERE email=? AND dept=?',[(address(data),d) for d in allowed])
        return {}
    if path in ('/agent','/role','/provider','/route'):
        db.execute('BEGIN IMMEDIATE')
        org = json.loads(db.execute('SELECT body FROM org').fetchone()[0])
        if path == '/agent':
            require(data.get('dept') in allowed,'denied')
            require('manage' in perms,'denied')
            a = agent(data,org)
            old = data.get('old')
            agents = org['agents']
            require(not any(x['name']==a['name'] and x['name']!=old for x in agents),'exists')
            if old:
                idx = [x['name'] for x in agents].index(old)
                require(agents[idx]['dept'] in allowed,'denied')
                previous = agents[idx]['dept']
                if org.get('leadAgents',{}).get(previous)==old:
                    org['leadAgents'][previous] = a['name'] if a['dept']==previous else None
                if old!=a['name']:
                    db.execute("UPDATE ai_usage SET agent=? WHERE kind='agent' AND agent=?",(a['name'],old))
                    db.execute('UPDATE agent_limits SET key=? WHERE key=?',('team:'+a['name'],'team:'+old))
                agents[idx] = a
            else:
                require(len(agents)<32)
                agents.append(a)
        elif path == '/route':
            require(owner,'denied')
            if data.get('remove') is True:
                require(not db.execute('SELECT 1 FROM personal_agents WHERE route=?',
                                       (field(data,'name'),)).fetchone(),'inuse')
            gateway.change(org,data)
        elif path == '/role':
            require(owner,'denied')
            name = field(data,'name',40)
            require(name not in ROLES and name not in ('__proto__','constructor','prototype'))
            require(set(data['permissions']) <= {'invite','manage','run'})
            org['roles'][name] = data['permissions']
        else:
            require(owner,'denied')
            org['model'] = provider(data)
        db.execute('UPDATE org SET body=?',(json.dumps(org),))
        governance.record(db,user['email'],path[1:])
        return {}
    if path == '/usage':
        return gateway.stats(db,user,data['days'])
    meter = gateway.Meter(org,user,DEFAULT_URL)
    meter.routes = policies.allowed(db,user['dept'],user['email'],meter.routes)
    if governance.restricted(db,user['dept']):
        meter.routes = {k:r for k,r in meter.routes.items() if r['provider']=='Ollama'}
        meter.connections = {'Ollama':(gateway.LOCAL,'')}
        if path in ('/explain','/draft'):
            raise ValueError('denied')

    if path in conversations.PATHS:
        require('run' in perms,'denied')
        return conversations.handle(db,path,data,user,meter,field,emit)
    if path in knowledge.PATHS:
        require('run' in perms,'denied')
        return knowledge.handle(db,path,data,user,meter,field)
    if path in coordination.PATHS:
        return coordination.handle(db,path,data,org,user,meter,field)
    if path in ('/personal','/thread','/clear','/chat'):
        require('run' in perms,'denied')
        return personal.handle(db,path,data,meter,field)

    def single(kind, role, payload, lang, route='Default'):
        require(route in meter.routes,'denied')
        personal.authorize(db,user['email'],[meter.routes[route]])
        control.authorize(db,'core',meter.routes[route])
        try:
            text = meter.call(kind,'',route,role,payload,lang)
        except Exception:
            text = None
        meter.flush(db)
        return text

    if path == '/probe':
        require(owner and data.get('approved') is True,'denied')
        name = field(data,'name')
        require(name in meter.routes and data.get('route') == meter.routes[name], 'changed')
        return dict(ok=bool(single('probe','Reply OK.', 'ping','en',name)))
    if path == '/draft':
        require('manage' in perms and data.get('approved') is True and org['model'],'denied')
        text = single('draft','Draft concise system instructions for a business assistant. '
                                 'Return instructions only.',field(data,'description',1000),data.get('lang'))
        return dict(text=text[:2000]) if text else dict(error='failed')
    require('run' in perms,'denied')
    if path in ('/ledger','/decision','/preview','/import','/complete'):
        return ops.handle(db,path,data,org,user)
    if path == '/explain':
        require(data.get('approved') is True and org['model'],'denied')
        row = db.execute('SELECT * FROM observations WHERE id=?',(data['id'],)).fetchone()
        require(row and row['dept'] in allowed,'denied')
        points = [json.loads(x['body']) for x in db.execute(
            'SELECT body FROM observations WHERE series=? AND period<=? ORDER BY period DESC LIMIT 2',
            (row['series'],row['period']))]
        for point in points:
            point.pop('series')
        policies.check_department(db,row['dept'],meter.routes.get('Default'))
        text = single('explain','Analyze only the supplied KPI records. Separate observations, hypotheses and missing evidence. '
                        'Cite source file and row. Do not infer causation. Suggest one check. Maximum 120 words.',
                        dict(question=field(data,'question',500), observations=points),data.get('lang'))
        return dict(text=text) if text else dict(error='failed')
    if path == '/inspect':
        return dict(names=list(core.analyze(data['csv'])))
    if path == '/run':
        staff = {a['name']:a for a in org['agents'] if a['dept'] in allowed}
        if data['mode']=='ai':
            coordinator = data.get('route','Default')
            require(coordinator in meter.routes and all(n in staff for n in data['team']))
            require(all(staff[n].get('route','Default') in meter.routes for n in data['team']))
            if 'plan' in data:
                names = [staff[n].get('route','Default') for n in data['team']] + [coordinator]
                require(data['plan'] == [meter.routes[n] for n in names], 'changed')
            else:
                require(all(staff[n].get('route','Default') == 'Default' for n in data['team'])
                        and coordinator == 'Default', 'changed')
            selected = [meter.routes[staff[n].get('route','Default')] for n in data['team']]
            for name,r in zip(data['team'],selected):
                policies.check_department(db,staff[name]['dept'],r)
                policies.check_department(db,staff[name]['dept'],meter.routes[coordinator])
            personal.authorize(db,user['email'],selected+[meter.routes[coordinator]])
            for name,route in zip(data['team'],selected):
                control.authorize(db,'team:'+name,route)
            control.authorize(db,'core',meter.routes[coordinator])
        if data['mode']=='ai' and data['csv']:
            depts = core.analyze(data['csv'])
            require(all(staff[n]['dept'] in depts for n in data['team']), 'mismatch')
        def invoke(name,role,payload,model,lang):
            route = staff[name].get('route','Default') if name else coordinator
            return meter.call('agent' if name else 'summary',name or '',route,role,payload,lang)

        model = meter.routes[coordinator]['model'] if data['mode']=='ai' else org['model']
        result = core.run(data,model,staff,invoke)
        meter.flush(db)
        db.execute('INSERT INTO reports(email,body) VALUES(?,?)',(user['email'],json.dumps(result)))
        return result
    raise ValueError('invalid')


class Handler(core.BaseHTTPRequestHandler):
    streaming = False
    timeout = 30

    def stream_event(self,event):
        if not self.streaming:
            self.send_response(200)
            self.send_header('Content-Type','application/x-ndjson; charset=utf-8')
            self.send_header('Cache-Control','no-store')
            self.send_header('X-Content-Type-Options','nosniff')
            self.end_headers()
            self.streaming = True
        try:
            self.wfile.write((json.dumps(event)+'\n').encode())
            self.wfile.flush()
        except OSError:
            pass

    def send(self, value, mime='application/json', code=200):
        if self.streaming:
            return self.stream_event(dict(done=value))
        sid = value.pop('cookie',None) if isinstance(value,dict) else None
        raw = value if isinstance(value,bytes) else json.dumps(value).encode()
        self.send_response(code)
        if sid is not None:
            secure = '; Secure' if isinstance(self.connection,ssl.SSLSocket) else ''
            self.send_header('Set-Cookie',f'yrval={sid}; Path=/; HttpOnly; SameSite=Strict; Max-Age={43200 if sid else 0}{secure}')
        self.send_header('Content-Type',mime+'; charset=utf-8')
        self.send_header('Content-Length',str(len(raw)))
        self.send_header('Cache-Control','no-store')
        self.send_header('Referrer-Policy','no-referrer')
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Content-Security-Policy',"default-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
        self.end_headers()
        self.wfile.write(raw)

    def serve(self):
        host = self.headers.get('Host')
        tls = isinstance(self.connection,ssl.SSLSocket)
        hosts = [f'localhost:{core.PORT}',f'127.0.0.1:{core.PORT}']
        if tls and os.getenv('YRVAL_HOST'):
            hosts.append(os.environ['YRVAL_HOST'])
        if host not in hosts:
            return self.send({},code=403)
        data = {}
        if self.command=='GET':
            files = {'/knowledge.js':('knowledge.js','text/javascript'),'/core.js':('core.js','text/javascript'),'/mark.svg':('mark.svg','image/svg+xml'),'/ops.js':('ops.js','text/javascript'),
                     '/operations.css':('operations.css','text/css'),'/week1.csv':('week1.csv','text/csv'),
                     '/week2.csv':('week2.csv','text/csv'),'/':('index.html','text/html'),'/app.js':('app.js','text/javascript'),
                     '/style.css':('style.css','text/css'),'/example.csv':('example.csv','text/csv'),
                     '/sample.csv':('sample.csv','text/csv')}
            files['/admin.js']=('admin.js','text/javascript')
            files['/chat.js']=('chat.js','text/javascript')
            files['/chat.css']=('chat.css','text/css')
            if self.path in files:
                name,mime=files[self.path]
                return self.send((core.STATIC/name).read_bytes(),mime)
            if self.path!='/state':
                return self.send({},code=404)
        else:
            if self.path=='/setup' and self.client_address[0]!='127.0.0.1' and os.getenv('YRVAL_LOOPBACK_CONTAINER')!='1' and not (tls and pilot.checks()['bootstrap']):
                return self.send({},code=403)
            if self.headers.get('Origin')!=('https://' if tls else 'http://')+host or self.headers.get('Content-Type')!='application/json':
                return self.send({},code=403)
        try:
            if self.command=='POST':
                size=int(self.headers.get('Content-Length',0))
                require(0<size<=(7000000 if self.path=="/upload" else 210000))
                data=json.loads(self.rfile.read(size))
                require(isinstance(data,dict))
            cookies=SimpleCookie(self.headers.get('Cookie',''))
            cookie=cookies['yrval'].value if 'yrval' in cookies else ''
            key=data.get('key','')
            require(isinstance(key,str) and len(key)<1000 and key.isascii() and key.isprintable())
            with closing(connect()) as db:
                exclusive = self.path in ('/consult','/message','/organize') or self.path in coordination.AI or self.path in ('/probe','/draft','/explain','/chat','/clear','/personal') or (
                    self.path == '/run' and data.get('mode') == 'ai')
                actor = auth(db,cookie) if exclusive else None
                with ExitStack() as locks, db:
                    if actor:
                        locks.enter_context(personal.account_lock(actor['email']))
                        if db.execute("SELECT 1 FROM model_policy WHERE scope='dept' AND subject=? AND cap IS NOT NULL",
                                      (actor['dept'],)).fetchone():
                            locks.enter_context(personal.account_lock(('department',actor['dept'])))
                        if self.path not in ('/personal','/clear','/chat','/assist') and not (
                                self.path=='/consult' and data.get('agent') is not None):
                            keys = {'core'}
                            if self.path=='/department-draft':
                                keys = {'team:'+field(data['packet'],'agent',60)}
                            if self.path=='/run':
                                keys.update('team:'+name for name in data['team'])
                            for unit in sorted(keys):
                                if db.execute('SELECT 1 FROM agent_limits WHERE key=?',(unit,)).fetchone():
                                    locks.enter_context(personal.account_lock(('unit',unit)))
                    emit = self.stream_event if self.path=='/message' and data.get('stream') is True else None
                    result=dispatch(db,self.path,data,cookie,emit,self.headers.get("User-Agent",""))
            if self.path in ('/setup','/provider') and key:
                core.KEY=key
            self.send(result)
        except (ValueError,TypeError,AttributeError,KeyError,sqlite3.IntegrityError,sqlcipher3.IntegrityError,core.csv.Error) as e:
            msg=str(e)
            self.send({'error':msg if re.fullmatch('[a-z]{3,15}',msg) else 'invalid'},code=400)
        except Exception:
            self.send({'error':'failed'},code=502)

    do_GET=do_POST=serve


if __name__=='__main__':
    core.ENDPOINT=DEFAULT_URL
    gateway.connections(DEFAULT_URL)
    bind = os.getenv('BIND','127.0.0.1')
    cert,keyfile = os.getenv('YRVAL_CERT'),os.getenv('YRVAL_TLS_KEY')
    if bool(cert)!=bool(keyfile):
        raise ValueError('Set both YRVAL_CERT and YRVAL_TLS_KEY')
    pilot.validate(bind)
    with closing(connect()):
        pass
    class PilotServer(core.ThreadingHTTPServer):
        request_queue_size = 64
    httpd = PilotServer((bind,core.PORT),Handler)
    if cert:
        ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        ctx.minimum_version = ssl.TLSVersion.TLSv1_2
        ctx.load_cert_chain(cert,keyfile)
        httpd.socket = ctx.wrap_socket(httpd.socket,server_side=True,do_handshake_on_connect=False)
    maintenance.schedule(DB)
    print(f"YRVAL OS {'https' if cert else 'http'}://{bind}:{core.PORT}",flush=True)
    httpd.serve_forever()
