import json
import threading
import unittest
from unittest.mock import patch

import gateway
import server
import test_workspace
import workspace


class GatewayTests(unittest.TestCase):
    setUp = test_workspace.WorkspaceTests.setUp
    call = test_workspace.WorkspaceTests.call

    def setUpRoutes(self):
        self.local = dict(name='Local', provider='Ollama', model='small', inputRate=1, outputRate=2)
        self.cloud = dict(name='Default', provider='Company', model='big')
        self.call('/provider', dict(model='big'), self.owner)
        self.call('/route', self.local, self.owner)
        self.call('/agent', dict(self.initial['agents'][0], old='Lead', route='Local'), self.owner)
        self.task = dict(mode='ai', prompt='private content', team=['Lead'], csv='', approved=True,
                         plan=[self.local, self.cloud])

    def test_routing(self):
        self.setUpRoutes()
        calls = []

        class Fake(server.BaseHTTPRequestHandler):
            def do_POST(self):
                req = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
                calls.append((self.path, self.headers.get('Authorization'), req['model']))
                self.send_response(200)
                self.end_headers()
                self.wfile.write(b'{"choices":[{"message":{"content":"ok"}}],'
                                 b'"usage":{"prompt_tokens":10,"completion_tokens":5}}')

        with server.ThreadingHTTPServer(('127.0.0.1', 0), Fake) as http:
            threading.Thread(target=http.serve_forever, daemon=True).start()
            base = f'http://127.0.0.1:{http.server_port}'
            try:
                with patch.multiple(server, KEY='company-test', ENDPOINT=base), \
                     patch.object(workspace, 'DEFAULT_URL', base+'/company'), \
                     patch.object(gateway, 'LOCAL', base+'/local'):
                    result = self.call('/run', self.task, self.owner)
            finally:
                http.shutdown()
        self.assertEqual(result['summary'], 'ok')
        self.assertEqual(calls, [('/local', None, 'small'), ('/company', 'Bearer company-test', 'big')])
        usage = self.call('/state', {}, self.owner)['usage']
        self.assertEqual(sum(r['tokens'] for r in usage), 30)
        self.assertIsNone(usage[0]['usd'])
        self.assertAlmostEqual(usage[1]['usd'], .00002)
        self.assertNotIn('private content', str(usage))

    def test_permissions(self):
        self.setUpRoutes()
        person = dict(self.user, email='staff@example.org', role='Employee', dept='Sales')
        code = self.call('/invite', person, self.owner)['ticket']
        staff = self.call('/join', dict(person, token=code))['cookie']
        probe = dict(name='Local', approved=True, route=self.local)
        for path in ['/route', '/probe']:
            with self.assertRaisesRegex(ValueError, 'denied'):
                self.call(path, probe, staff)
        with patch.object(server, 'ask', side_effect=TimeoutError()):
            self.assertFalse(self.call('/probe', probe, self.owner)['ok'])
        self.assertFalse(self.call('/state', {}, staff)['usage'])
        row = self.call('/state', {}, self.owner)['usage'][0]
        self.assertEqual(row['errors'], 1)
        self.assertIsNone(row['tokens'])

    def test_invalid_routes(self):
        self.setUpRoutes()
        for change in [dict(provider='http://example.org'), dict(inputRate='nan'),
                       dict(outputRate=-1), dict(name='default')]:
            with self.assertRaises(ValueError):
                self.call('/route', dict(dict(self.local, name='New'), **change), self.owner)
        with self.assertRaisesRegex(ValueError, 'inuse'):
            self.call('/route', dict(name='Local', remove=True), self.owner)

    def test_confirmation(self):
        self.setUpRoutes()
        with patch.object(server, 'ask') as ask:
            for change in [dict(plan=[]), dict(approved=False), dict(route='Local')]:
                with self.assertRaises(ValueError):
                    self.call('/run', dict(self.task, **change), self.owner)
            ask.assert_not_called()

    def test_local_only(self):
        self.setUpRoutes()
        self.call('/provider', dict(model=''), self.owner)
        task = dict(self.task, route='Local', plan=[self.local]*2)
        with patch.object(server, 'ENDPOINT', 'unused'), patch.object(server, 'ask', return_value='ok') as ask:
            self.assertEqual(self.call('/run', task, self.owner)['summary'], 'ok')
            self.assertTrue(all(c.kwargs['key'] == '' for c in ask.call_args_list))

    def test_usage_windows(self):
        with self.db:
            self.db.executemany("""INSERT INTO ai_usage(created,actor,agent,ok)
                VALUES(datetime('now',?),?,?,1)""", [
                ('-1 day','a','A'), ('-9 days','a','B'), ('-31 days','a','C'),
                ('-1 day','b','D')])
        for days, expected in [(7,2),(30,3),(0,4)]:
            result = self.call('/usage',dict(days=days),self.owner)
            self.assertEqual(result['totals']['calls'], expected)
            self.assertEqual(len(result['usage']), expected)
        staff = dict(email='a', role='Employee')
        self.assertEqual(gateway.stats(self.db,staff,7)['totals']['calls'],1)
        with self.assertRaises(ValueError):
            self.call('/usage',dict(days=-1),self.owner)

    def test_usage_cap(self):
        with self.db:
            self.db.executemany('INSERT INTO ai_usage(actor,agent,ok) VALUES(?,?,0)',
                                [('a',str(i)) for i in range(205)])
        report = self.call('/usage',dict(days=7),self.owner)
        self.assertEqual(len(report['usage']),200)
        self.assertEqual(report['usage'][0]['agent'],'204')
        self.assertEqual(report['totals']['errors'],205)
