import json
import tempfile
import threading
import unittest
from pathlib import Path
from unittest.mock import patch

import server


class Tests(unittest.TestCase):
    def setUp(self):
        self.csv = (server.STATIC / 'example.csv').read_text(encoding='utf8')
        self.task = dict(prompt='Сводка', team=['Продажи', 'Поддержка'], csv=self.csv, mode='local')

    def test_report(self):
        r = server.run(self.task)
        self.assertIn('проверено — 4', r['summary'])
        self.assertIn('динамики — 2', r['summary'])
        self.assertNotIn('Маркетинг', str(r))
        self.assertIn('+50,0%', r['summary'])

    def test_zero(self):
        row = server.analyze('department,metric,previous,current,goal\na,b,0,1,down')['a'][0]
        self.assertTrue(row['risk'])
        self.assertIn('база 0', row['text'])

    def test_invalid(self):
        for bad in ['', 'unknown', self.csv.replace('45,43','NaN,43')]:
            with self.assertRaises(ValueError):
                server.analyze(bad)

    def test_unknown_team(self):
        with self.assertRaises(ValueError):
            server.run(dict(self.task, team=['X']))

    def test_consent(self):
        with patch.multiple(server, MODEL='mock', ENDPOINT='http://localhost'):
            with self.assertRaises(ValueError):
                server.run(dict(self.task, mode='ai'))

    def test_history(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(server,'DB',Path(tmp)/'test.db'):
            for i in range(22):
                server.history({'i': i})
            self.assertEqual([x['i'] for x in server.history()],list(range(21,1,-1)))

    def test_api(self):
        calls = []

        class Fake(server.BaseHTTPRequestHandler):
            def do_POST(self):
                req = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
                calls.append(json.loads(req['messages'][1]['content']))
                self.send_response(200)
                self.end_headers()
                self.wfile.write(b'{"choices":[{"message":{"content":"ok"}}]}')

        with server.ThreadingHTTPServer(('127.0.0.1',0), Fake) as http:
            threading.Thread(target=http.serve_forever,daemon=True).start()
            url = f'http://127.0.0.1:{http.server_port}/v1/chat/completions'
            try:
                with patch.multiple(server, MODEL='mock', ENDPOINT=url), patch.dict(server.os.environ, AI_KEY='test'):
                    result = server.run(dict(self.task,mode='ai',approved=True))
            finally:
                http.shutdown()
        self.assertEqual(result['summary'],'ok')
        self.assertEqual(len(calls),3)
        self.assertEqual(len(calls[-1]['reports']),2)
        for call in calls[:-1]:
            self.assertEqual(len(call['facts']),2)
            self.assertNotIn('Маркетинг',str(call))
            self.assertNotEqual('Выручка' in str(call),'Время ответа' in str(call))
