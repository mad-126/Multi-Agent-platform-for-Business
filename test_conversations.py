import io
import unittest
from unittest.mock import patch

import server
import test_personal


class ChatTests(unittest.TestCase):
    setUp = test_personal.PersonalTests.setUp
    call = test_personal.PersonalTests.call

    def send(self,**params):
        data = dict(project='Sales',prompt='Where?',routes=[self.route],approved=True)
        return self.call('/message',dict(data,**params),self.staff)

    def test_isolation_and_search(self):
        with patch.object(server,'ask',return_value='Отчёт'):
            chat = self.send()['id']
        for path in ('/conversation','/organize','/message'):
            with self.assertRaisesRegex(ValueError,'denied'):
                self.call(path,dict(id=chat,delete=True),self.owner)
        self.call('/organize',dict(id=chat,project='Ops',favorite=True,title='My work'),self.staff)
        search = dict(query='ОТЧЁТ')
        self.assertFalse(self.call('/conversations',search,self.owner)['items'])
        item = self.call('/conversations',search,self.staff)['items'][0]
        self.assertEqual((item['project'],item['favorite']),('Ops',1))
        self.call('/organize',dict(id=chat,delete=True),self.staff)
        self.assertFalse(self.call('/conversations',search,self.staff)['items'])

    def test_sources_and_context(self):
        source = self.call('/upload',dict(scope='private',title='File',note='Secret receipt'),self.staff)
        ref = self.call('/find',dict(doc=source['id']),self.staff)['hits'][0]['ref']
        with patch.object(server,'ask',return_value='Receipt [1]') as ask:
            chat = self.send(refs=[ref])['id']
            self.assertIn('Secret receipt',str(ask.call_args))
            turn = self.call('/conversation',dict(id=chat),self.staff)['turns'][0]
            self.assertNotIn('Secret receipt',str(turn))
            self.assertTrue(turn['responses'][0]['cited'])
            self.send(id=chat,context=[turn['id']])
            self.assertIn('Receipt [1]',str(ask.call_args))
            with self.assertRaisesRegex(ValueError,'changed'):
                self.send(id=chat,context=[turn['id']])
            self.call('/forget',source,self.staff)
            with self.assertRaisesRegex(ValueError,'changed'):
                self.call('/citation',dict(refs=[ref]),self.staff)
            with self.assertRaisesRegex(ValueError,'changed'):
                self.send(refs=[ref])
            self.assertEqual(ask.call_count,2)

    def test_compare_and_caps(self):
        other = dict(self.route,name='Second',model='second')
        self.call('/route',other,self.owner)
        with patch.object(server,'ask',side_effect=['A','B']) as ask:
            for routes in ([],[self.route,self.route],[dict(other,model='wrong')]):
                with self.assertRaisesRegex(ValueError,'changed'):
                    self.send(routes=routes)
            chat = self.send(routes=[self.route,other])['id']
            self.assertEqual(ask.call_count,2)
            result = self.call('/conversation',dict(id=chat),self.staff)
            self.assertEqual([x['text'] for x in result['turns'][0]['responses']],['A','B'])
            self.assertEqual(self.call('/usage',dict(days=0),self.staff)['totals']['calls'],2)
        def priced(*args,usage,**kwargs):
            usage.update(prompt_tokens=500000,completion_tokens=0)
            return 'ok'
        with patch.object(server,'ask',side_effect=priced) as ask:
            self.call('/agent-limit',dict(unit='core',cap='1'),self.owner)
            result = self.send(routes=[self.route,other])
            self.assertEqual(result['failed'],[dict(index=1,error='budget')])
            self.assertEqual(ask.call_count,1)

    def test_stream(self):
        body = 'data: {"choices":[{"delta":{"content":"Ответ"}}]}\n\n'
        usage = {}
        chunks = []
        raw = body+'data: {"choices":[],"usage":{"prompt_tokens":12}}\n\ndata: [DONE]\n'
        self.assertEqual(server.read_stream(io.BytesIO(raw.encode()),chunks.append,usage),'Ответ')
        self.assertEqual(chunks,['Ответ'])
        self.assertEqual(usage['prompt_tokens'],12)
        with self.assertRaises(RuntimeError):
            server.read_stream(io.BytesIO(body.encode()),chunks.append,{})
