import unittest
from unittest.mock import patch

import test_conversations


class PolicyTests(unittest.TestCase):
    setUp = test_conversations.ChatTests.setUp
    call = test_conversations.ChatTests.call
    send = test_conversations.ChatTests.send

    def test_intersection(self):
        dept = dict(scope='dept',subject='Sales',routes=['Fast'],cap='0')
        member = dict(scope='email',subject=self.limit['email'],routes=[])
        with self.assertRaises(ValueError):
            self.call('/model-policy',dept,self.staff)
        self.call('/model-policy',dept,self.owner)
        with patch('server.ask') as ask:
            with self.assertRaisesRegex(ValueError,'budget'):
                self.send()
            self.call('/model-policy',dict(dept,cap='10'),self.owner)
            self.call('/model-policy',member,self.owner)
            self.assertEqual(self.call('/state',{},self.staff)['routes'],[])
            with self.assertRaisesRegex(ValueError,'changed'):
                self.send()
            ask.assert_not_called()
            self.call('/model-policy',dict(member,routes=None),self.owner)
            ask.return_value = 'ok'
            self.send()
        state = self.call('/state',{},self.owner)
        self.assertEqual(state['spend'][0]['unknown'],1)
        self.assertEqual(state['byProvider'][0]['calls'],1)

    def test_local_and_failover(self):
        other = dict(self.route,name='Local',model='llm',provider='Ollama')
        self.call('/route',other,self.owner)
        doc = self.call('/upload',dict(scope='private',local=True,title='x',note='internal'),self.staff)
        ref = self.call('/find',dict(doc=doc['id']),self.staff)['hits'][0]['ref']
        pair = [other,self.route]
        with patch('server.ask',side_effect=['answer',OSError(),'reply','local']) as ask:
            with self.assertRaisesRegex(ValueError,'localonly'):
                self.send(routes=pair,fallback=True,refs=[ref])
            self.send(routes=pair,fallback=True)
            self.assertEqual(ask.call_count,1)
            chat = self.send(routes=pair,fallback=True)
            self.assertEqual(ask.call_count,3)
            self.assertEqual(self.call('/conversation',chat,self.staff)['turns'][0]['responses'][0]['name'],'Fast')
            chat = self.send(routes=[other],refs=[ref])
            self.call('/forget',doc,self.staff)
            with self.assertRaisesRegex(ValueError,'localonly'):
                self.send(id=chat['id'])
            self.assertEqual(ask.call_count,4)

    def test_issue(self):
        agent = dict(self.config,email=self.limit['email'],name='Copy')
        with self.assertRaises(ValueError):
            self.call('/issue-agent',agent,self.staff)
        self.call('/issue-agent',agent,self.owner)
        self.assertIn('Copy',[a['name'] for a in self.call('/state',{},self.staff)['personal']])
        with self.assertRaises(ValueError):
            self.call('/issue-agent',dict(agent,id=self.id),self.owner)
        self.call('/model-policy',dict(scope='dept',subject='Sales',routes=[]),self.owner)
        with self.assertRaisesRegex(ValueError,'changed'):
            self.call('/issue-agent',dict(agent,name='Blocked'),self.owner)
