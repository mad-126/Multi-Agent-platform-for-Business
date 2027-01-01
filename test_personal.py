import json
import os
import unittest
from unittest.mock import patch

import gateway
import personal
import server
import test_workspace
import workspace


class PersonalTests(unittest.TestCase):
    call = test_workspace.WorkspaceTests.call

    def setUp(self):
        test_workspace.WorkspaceTests.setUp(self)
        self.route = dict(name='Fast', model='small', provider='Company', inputRate=2, outputRate=5)
        self.call('/route', self.route, self.owner)
        person = dict(self.user, email='staff@example.org', role='Employee', dept='Sales')
        code = self.call('/invite',person,self.owner)['ticket']
        self.staff = self.call('/join', dict(person,token=code))['cookie']
        self.config = dict(name='Private', route='Fast', instruction='Private instructions')
        self.id = self.call('/personal',self.config,self.staff)['id']
        self.chat = dict(id=self.id, prompt='Private question', approved=True, route=self.route)
        self.limit = dict(email=person['email'],cap='1')

    def test_isolation(self):
        with patch.object(server,'ask',return_value='Private reply'):
            self.call('/chat',self.chat,self.staff)
        for path in ['/clear','/chat','/thread','/personal']:
            with self.assertRaisesRegex(ValueError,'denied'):
                self.call(path,dict(self.config,id=self.id),self.owner)
        state = self.call('/state',{},self.owner)
        self.assertNotIn('Private',json.dumps(state))
        self.assertEqual(state['usage'][0]['kind'],'personal')
        self.assertEqual(len(self.call('/thread',self.chat,self.staff)['turns']),1)
        self.call('/clear',self.chat,self.staff)
        self.assertFalse(self.call('/thread',self.chat,self.staff)['turns'])

    def test_context_opt_in(self):
        with patch.object(server,'ask',return_value='ok') as ask:
            self.call('/chat',self.chat,self.staff)
            self.call('/chat',self.chat,self.staff)
            self.assertNotIn('history',ask.call_args.args[1])
            turns = self.call('/thread',self.chat,self.staff)['turns']
            self.call('/chat',dict(self.chat,context=True,turns=[t['id'] for t in turns]),self.staff)
            self.assertEqual(len(ask.call_args.args[1]['history']),2)
            for change in [dict(approved=False),dict(route={}),dict(context=True,turns=[])]:
                with self.assertRaises(ValueError):
                    self.call('/chat',dict(self.chat,**change),self.staff)
            self.assertEqual(ask.call_count,3)

    def test_monthly_threshold(self):
        with self.assertRaisesRegex(ValueError,'denied'):
            self.call('/budget',self.limit,self.staff)
        self.call('/budget',self.limit,self.owner)
        with self.db:
            self.db.execute("INSERT INTO ai_usage(actor,usd,created) VALUES(?,2,datetime('now','-2 months'))",
                            (self.limit['email'],))
        def answer(*args,usage,**kwargs):
            usage.update(prompt_tokens=500000,completion_tokens=0)
            return 'ok'
        with patch.object(server,'ask',side_effect=answer) as ask:
            self.call('/chat',self.chat,self.staff)
            with self.assertRaisesRegex(ValueError,'budget'):
                self.call('/chat',self.chat,self.staff)
            self.assertEqual(ask.call_count,1)
        self.assertEqual(self.call('/state',{},self.staff)['budgets'][0]['spent'],1)
        with personal.account_lock('test'), self.assertRaisesRegex(ValueError,'running'):
            with personal.account_lock('test'):
                self.fail()

    def test_limits_apply_to_team(self):
        self.call('/provider',dict(model='default'),self.owner)
        task = dict(prompt='test',mode='ai',csv='',team=['Lead'],approved=True)
        with patch.object(server,'ask') as ask:
            for cap,error in [('0','budget'),('2','unpriced')]:
                self.call('/budget',dict(self.limit,cap=cap),self.owner)
                with self.assertRaisesRegex(ValueError,error):
                    self.call('/run',task,self.staff)
            ask.assert_not_called()

    def test_separate_providers(self):
        config = {k:dict(url='https://'+k+'.example.org/api',key=k+'-secret') for k in ('one','two')}
        with patch.dict(os.environ,YRVAL_PROVIDERS=json.dumps(config)), patch.object(server,'ask',return_value='OK') as ask:
            for name in config:
                route = dict(self.route,name=name,provider=name)
                self.call('/route',route,self.owner)
                self.call('/probe',dict(name=name,route=route,approved=True),self.owner)
                self.assertEqual(ask.call_args.kwargs['key'],config[name]['key'])
                self.assertEqual(ask.call_args.kwargs['endpoint'],config[name]['url'])
            self.assertNotIn('-secret',json.dumps(self.call('/state',{},self.staff)))
        with patch.dict(os.environ,YRVAL_PROVIDERS='{"bad":{"url":"http://bad","key":"test"}}'):
            with self.assertRaises(ValueError):
                gateway.connections('')

    def test_upgrade(self):
        with self.db:
            self.db.execute('INSERT INTO reports(email,body) VALUES(?,?)',(self.user['email'],'{"prompt":"existing"}'))
            for table in ('personal_agents','personal_turns','budgets'):
                self.db.execute('DROP TABLE '+table)
        db = workspace.connect()
        self.addCleanup(db.close)
        state = workspace.dispatch(db,'/state',{},self.owner)
        self.assertEqual(state['history'][0]['prompt'],'existing')
        self.assertEqual(state['routes'][0]['name'],'Fast')
        self.assertEqual(state['personal'],[])
