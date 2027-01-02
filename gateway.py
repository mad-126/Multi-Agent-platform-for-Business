"""Company model catalogue and per-call accounting. No request bodies in the ledger."""
import json
import math
import os
import re
import threading
from urllib.parse import urlsplit

import server

LOCAL = 'http://127.0.0.1:11434/v1/chat/completions'
SCHEMA = """
CREATE TABLE IF NOT EXISTS ai_usage(
 created TEXT DEFAULT CURRENT_TIMESTAMP, actor TEXT, kind TEXT, agent TEXT,
 provider TEXT, model TEXT, ok INTEGER, incoming INTEGER, outgoing INTEGER, usd REAL
);
CREATE INDEX IF NOT EXISTS usage_actor ON ai_usage(actor);
"""


def connections(endpoint):
    result = {'Company': (endpoint,server.KEY), 'Ollama': (LOCAL,'')}
    extra = json.loads(os.getenv('YRVAL_PROVIDERS') or '{}')
    if not isinstance(extra,dict) or len(extra)>16:
        raise ValueError('providers')
    for name, config in extra.items():
        if (not re.fullmatch(r'[A-Za-z][A-Za-z0-9_-]{0,31}',name)
                or name.lower() in ('company','ollama','constructor','prototype')
                or not isinstance(config,dict)):
            raise ValueError('providers')
        url, key = config.get('url'),config.get('key')
        if not isinstance(url,str) or not isinstance(key,str) or not key or not key.isascii() or not key.isprintable():
            raise ValueError('providers')
        parts = urlsplit(url)
        if (parts.scheme!='https' or not parts.hostname or parts.username is not None
                or parts.query or parts.fragment or not url.isascii() or not url.isprintable()):
            raise ValueError('providers')
        result[name] = (url,key)
    return result


def catalog(org):
    routes = list(org.get('routes', []))
    if org['model']:
        routes.insert(0, dict(name='Default', provider='Company', model=org['model']))
    return {r['name']: r for r in routes}


def change(org, data):
    routes = org.setdefault('routes', [])
    name = data['name'].strip()
    if data.get('remove') is True:
        if any(a.get('route') == name for a in org['agents']):
            raise ValueError('inuse')
        route = next((r for r in routes if r['name'] == name), None)
        if route is None:
            raise ValueError('invalid')
        routes.remove(route)
        return
    model = data['model'].strip()
    if not (0 < len(name) <= 48 and name.isprintable() and 0 < len(model) <= 120
            and model.isprintable() and data['provider'] in connections(server.ENDPOINT)
            and len(routes) < 32):
        raise ValueError('invalid')
    if name.casefold() in {'default', *(r['name'].casefold() for r in routes)}:
        raise ValueError('exists')
    route = dict(name=name, model=model, provider=data['provider'])
    for k in ('inputRate', 'outputRate'):
        if data.get(k) not in (None, ''):
            rate = float(data[k])
            if not math.isfinite(rate) or not 0 <= rate <= 1e6:
                raise ValueError('invalid')
            route[k] = rate
    routes.append(route)


def stats(db, user, days=0):
    if type(days) is not int or days not in (0, 7, 30):
        raise ValueError('invalid')
    filters, args = [], []
    if user['role'] != 'Owner':
        filters.append('actor=?')
        args.append(user['email'])
    if days:
        filters.append("created >= datetime('now', ?)")
        args.append(f'-{days} days')
    clause = ' WHERE ' + ' AND '.join(filters) if filters else ''
    measures = """COUNT(*) AS calls, COALESCE(SUM(1-ok),0) AS errors,
                  SUM(incoming + outgoing) AS tokens, COUNT(incoming + outgoing) AS measured,
                  SUM(usd) AS usd, COUNT(usd) AS priced"""
    # Both summaries use the same snapshot. The row cap applies only to detail.
    rows = db.execute(f"""
        WITH scoped AS (SELECT rowid AS seq, * FROM ai_usage {clause}),
        detail AS (
            SELECT actor, kind, agent, provider, model, {measures}, MAX(seq) AS latest
            FROM scoped GROUP BY actor, kind, agent, provider, model
            ORDER BY latest DESC LIMIT 200
        )
        SELECT NULL AS actor, NULL AS kind, NULL AS agent, NULL AS provider, NULL AS model,
               {measures}, NULL AS latest FROM scoped
        UNION ALL SELECT * FROM detail ORDER BY latest ASC
        """, args)
    total = dict(rows.fetchone())
    providers = [dict(r) for r in db.execute(f"SELECT provider,{measures} FROM ai_usage {clause} GROUP BY provider",args)]
    return dict(byProvider=providers,usage=list(reversed([dict(r) for r in rows])), totals=total, days=days)


class Meter:
    def __init__(self, org, user, endpoint):
        self.routes = catalog(org)
        self.actor = user['email']
        self.connections = connections(endpoint)
        self.events = []
        self.lock = threading.Lock()

    def call(self, kind, agent, route, role, payload, lang):
        r = self.routes[route]
        endpoint, key = self.connections[r['provider']]
        usage = {}
        ok = False
        try:
            options = {'stream':self.stream} if getattr(self,'stream',None) else {}
            if kind in ('core-routing','core-brief') and r['provider']=='Ollama':
                if kind=='core-routing':
                    props = {'department':dict(type='string',enum=payload['departments']),
                             'task':dict(type='string',minLength=1,maxLength=1000)}
                else:
                    props = {'id':dict(type='integer',enum=[a['id'] for a in payload['accepted']]),
                             'quote':dict(type='string'),'question':dict(type='string')}
                options['schema'] = dict(type='array',minItems=1,maxItems=min(12,len(
                    payload.get('departments',payload.get('accepted')))),items=dict(type='object',
                    properties=props,required=list(props),additionalProperties=False))
            answer = server.ask(role, payload, r['model'], lang,
                                endpoint=endpoint, key=key, usage=usage,**options)
            ok = True
            return answer
        finally:
            def count(k):
                n = usage.get(k)
                return n if type(n) is int and 0 <= n <= 10**10 else None
            i, o = count('prompt_tokens'), count('completion_tokens')
            cost = None
            if i is not None and o is not None and 'inputRate' in r and 'outputRate' in r:
                cost = (i * r['inputRate'] + o * r['outputRate']) / 1e6
            if r.get('inputRate') == r.get('outputRate') == 0:
                cost = 0
            with self.lock:
                self.events.append((self.actor, kind, agent, r['provider'], r['model'], ok, i, o, cost))

    def flush(self, db):
        db.executemany("""INSERT INTO ai_usage
            (actor,kind,agent,provider,model,ok,incoming,outgoing,usd)
            VALUES (?,?,?,?,?,?,?,?,?)""", self.events)
