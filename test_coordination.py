import unittest
from unittest.mock import patch

import server
import test_personal


class CoordinationTests(unittest.TestCase):
    setUp = test_personal.PersonalTests.setUp
    call = test_personal.PersonalTests.call

    def request(self):
        return dict(goal='Reduce delays',due='2020-05-01',approved=True,ref='unique',
                    rows=[dict(actor=self.limit['email'],task='Check shifts'),
                          dict(actor=self.user['email'],task='Confidential payroll')])

    def assign(self):
        return self.call('/assign', self.request(), self.owner)['id']

    def test_suspend_and_restore(self):
        self.assign()
        person = dict(self.user,email=self.limit['email'])
        other = self.call('/login',person)['cookie']
        change = dict(email=person['email'],suspended=True)
        for _ in range(2):
            self.call('/access',change,self.owner)
        for token in (other,self.staff):
            self.assertNotIn('me',self.call('/state',{},token))
            with self.assertRaisesRegex(ValueError,'credentials'):
                self.items(token)
        with self.assertRaisesRegex(ValueError,'credentials'):
            self.call('/login',person)
        with self.assertRaisesRegex(ValueError,'denied'):
            self.call('/assign',dict(self.request(),ref='next'),self.owner)
        board = self.call('/missions',{},self.owner)
        self.assertNotIn(person['email'],[p['email'] for p in board['team']])
        self.assertEqual(len(board['items']),2)
        self.call('/access',dict(change,suspended=False),self.owner)
        self.assertNotIn('me',self.call('/state',{},other))
        fresh = self.call('/login',person)['cookie']
        self.assertEqual(len(self.items(fresh)),1)
        self.call('/assign',dict(self.request(),ref='next'),self.owner)
        state = self.call('/state',{},self.owner)
        self.assertEqual(state['suspended'],[])
        self.assertEqual([e['suspended'] for e in state['accessEvents']],[0,1])
        self.assertEqual(state['accessEvents'][0]['actor'],self.user['email'])

    def test_access_owner_only(self):
        for target, token in [(self.user['email'],self.owner),('missing@example.org',self.owner),
                              (self.limit['email'],self.staff)]:
            with self.assertRaisesRegex(ValueError,'denied'):
                self.call('/access',dict(email=target,suspended=True),token)
        with self.assertRaisesRegex(ValueError,'invalid'):
            self.call('/access',dict(email=self.limit['email'],suspended='false'),self.owner)
        self.assertEqual(self.call('/state',{},self.owner)['accessEvents'],[])
        for key in ('accessEvents','suspended'):
            self.assertNotIn(key,self.call('/state',{},self.staff))

    def items(self, sid):
        return self.call('/missions',{},sid)['items']

    def test_isolation_and_retries(self):
        self.assertEqual(self.assign(),self.assign())
        self.assertEqual(len(self.items(self.owner)),2)
        board = self.call('/missions',{},self.staff)
        self.assertEqual(len(board['items']),1)
        self.assertTrue(board['items'][0]['late'])
        self.assertNotIn('payroll',str(board))
        self.assertFalse(board['team'])
        with self.assertRaises(ValueError):
            self.call('/assign',self.request(),self.staff)
        with self.assertRaises(ValueError):
            self.call('/advance',dict(id=2,revision=0,action='working'),self.staff)
        with self.assertRaises(ValueError):
            self.call('/assign',dict(self.request(),goal='Changed'),self.owner)

    def test_review(self):
        self.assign()
        def step(sid, rev, action, **values):
            self.call('/advance',dict(id=1,revision=rev,action=action,**values),sid)
        with self.assertRaises(ValueError):
            step(self.owner,0,'accepted')
        step(self.staff,0,'working')
        with self.assertRaisesRegex(ValueError,'changed'):
            step(self.staff,0,'review',result='Stale')
        step(self.staff,1,'review',result='First')
        with self.assertRaises(ValueError):
            step(self.staff,2,'accepted')
        with self.assertRaises(ValueError):
            step(self.owner,2,'returned',feedback=' ')
        step(self.owner,2,'returned',feedback='Add numbers')
        step(self.staff,3,'review',result='Second')
        step(self.owner,4,'accepted')
        row = self.items(self.staff)[0]
        self.assertEqual(row['result'],'Second')
        self.assertFalse(row['late'])
        with self.assertRaises(ValueError):
            step(self.staff,5,'review',result='Replace')

    def test_atomic_assignment(self):
        for change in [dict(due='2026-02-29'),dict(approved=False),dict(rows=[]),
                       dict(rows=[self.request()['rows'][0]]*2),
                       dict(rows=[self.request()['rows'][0],dict(actor='unknown',task='test')])]:
            with self.assertRaises(ValueError):
                self.call('/assign',dict(self.request(),**change),self.owner)
        self.assertEqual(self.items(self.owner),[])

    def test_planner(self):
        plan = dict(self.request(),route=self.route,model='Fast')
        with patch.object(server,'ask',side_effect=['not JSON','["one"]','["one","two"]']) as ask:
            for _ in range(2):
                self.assertEqual(self.call('/plan',plan,self.owner)['error'],'badplan')
            self.assertEqual(self.call('/plan',plan,self.owner)['proposals'],['one','two'])
            self.assertNotIn('@',str(ask.call_args))
            self.assertNotIn('payroll',str(ask.call_args))
        self.assertFalse(self.items(self.staff))

    def test_ai_boundaries(self):
        mid = self.assign()
        assist = dict(id=1,revision=0,agent=self.id,route=self.route,approved=True)
        brief = dict(mission=mid,model='Fast',versions=[[1,0],[2,0]],route=self.route,approved=True)
        with patch.object(server,'ask',return_value='draft') as ask:
            for path,data,sid in [('/brief',brief,self.staff),('/assist',assist,self.owner),
                                  ('/assist',dict(assist,approved=False),self.staff),
                                  ('/brief',dict(brief,versions=[]),self.owner)]:
                with self.assertRaises(ValueError):
                    self.call(path,data,sid)
            ask.assert_not_called()
            self.call('/assist',assist,self.staff)
            self.assertNotIn('payroll',str(ask.call_args))
            self.assertFalse(self.items(self.owner)[0]['result'])
            self.call('/advance',dict(id=2,revision=0,action='review',result='Confirmed'),self.owner)
            self.call('/advance',dict(id=2,revision=1,action='accepted'),self.owner)
            brief['versions']=[[1,0],[2,2]]
            self.call('/brief',brief,self.owner)
            self.assertNotIn('Private',str(ask.call_args))
            self.assertNotIn('@',str(ask.call_args))
            self.call('/budget',dict(self.limit,cap='0'),self.owner)
            with self.assertRaisesRegex(ValueError,'budget'):
                self.call('/assist',assist,self.staff)
            self.assertEqual(ask.call_count,2)
