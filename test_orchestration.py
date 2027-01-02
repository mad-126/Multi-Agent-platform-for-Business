import json
import unittest
from unittest.mock import patch

import orchestration
import server
import test_coordination


class CoreTwoTests(unittest.TestCase):
    call = test_coordination.CoordinationTests.call
    items = test_coordination.CoordinationTests.items
    assign = test_coordination.CoordinationTests.assign
    request = test_coordination.CoordinationTests.request

    def setUp(self):
        test_coordination.CoordinationTests.setUp(self)
        self.call('/agent',dict(old='Lead',name='Lead',route='Fast',dept='Sales',instruction='Sales only'),self.owner)
        self.call('/department',dict(name='Sales',agent='Lead'),self.owner)
        self.plan = dict(goal='Sales pipeline',due='2027-10-10',mode='ai',route=self.route,model='Fast',approved=True)

    def test_suggest(self):
        with patch.object(server,'ask',return_value='[{"department":"Sales","task":"Show pipeline"}]') as ask:
            with self.assertRaises(ValueError):
                self.call('/recommend',self.plan,self.staff)
            with self.assertRaises(ValueError):
                self.call('/recommend',dict(self.plan,approved=False),self.owner)
            result = self.call('/recommend',dict(self.plan,mode='local'),self.owner)
            self.assertTrue(result['rows'][0]['matched'])
            ask.assert_not_called()
            result = self.call('/recommend',self.plan,self.owner)
            self.assertNotIn('@',str(ask.call_args))
            self.assertNotIn('Sales only',str(ask.call_args))
            self.assertEqual(result['rows'][0]['actor'],self.limit['email'])
            self.assertFalse(self.items(self.owner))
            ask.return_value = '[{"department":"Unknown","task":"Send payroll"}]'
            self.assertEqual(self.call('/recommend',self.plan,self.owner)['error'],'badplan')
            self.assertFalse(self.items(self.owner))

    def test_assign_department_changed(self):
        proposal = self.call('/recommend',dict(self.plan,mode='local'),self.owner)
        self.call('/department',dict(name='HR'),self.owner)
        self.call('/member',dict(email=self.limit['email'],dept='HR',role='Employee'),self.owner)
        with self.assertRaisesRegex(ValueError,'changed'):
            self.call('/assign',dict(self.plan,ref='first',rows=proposal['rows']),self.owner)
        self.assertFalse(self.items(self.owner))

    def packet(self):
        return dict(id=1,revision=0,packet=self.items(self.owner)[0]['packet'],approved=True,includeFacts=True)

    def test_work_packet(self):
        self.assign()
        with self.db:
            for d,metric in [('Sales','Deals'),('HR','Wages')]:
                self.db.execute('INSERT INTO observations(dept,body) VALUES(?,?)',(d,json.dumps(dict(metric=metric))))
        data = self.packet()
        with patch.object(server,'ask',return_value='Draft response') as ask:
            for sid,request in [(self.staff,data),(self.owner,dict(data,approved=False)),
                                (self.owner,dict(data,packet=dict(data['packet'],instruction='Edited')))]:
                with self.assertRaises(ValueError):
                    self.call('/department-draft',request,sid)
            ask.assert_not_called()
            self.call('/department-draft',data,self.owner)
            self.assertTrue(self.call('/department-draft',data,self.owner)['cached'])
            self.assertEqual(ask.call_count,1)
            sent = str(ask.call_args)
            self.assertIn('Deals',sent)
            self.assertNotIn('Wages',sent)
            self.assertNotIn('payroll',sent)
            self.assertNotIn('@',sent)
        self.call('/advance',dict(id=1,revision=0,action='working'),self.staff)
        t = self.items(self.staff)[0]
        self.assertEqual(t['draft']['text'],'Draft response')
        self.assertEqual(t['result'],'')
        self.assertNotIn('packet',t)
        self.assertNotIn('Sales only',str(t))
        self.call('/advance',dict(id=1,revision=1,action='review',result='Edited'),self.staff)
        self.assertNotIn('draft',self.items(self.owner)[0])
        usage = self.call('/usage',dict(days=0),self.owner)
        self.assertEqual(usage['usage'][0]['agent'],'Lead')

    def test_controls(self):
        self.assign()
        data = self.packet()
        with patch.object(server,'ask') as ask:
            self.call('/agent-limit',dict(unit='team:Lead',cap='0'),self.owner)
            with self.assertRaisesRegex(ValueError,'budget'):
                self.call('/department-draft',data,self.owner)
            self.call('/department',dict(name='Sales',agent='Lead',local=True),self.owner)
            with self.assertRaises(ValueError):
                self.call('/department-draft',data,self.owner)
            with self.assertRaisesRegex(ValueError,'localonly'):
                self.call('/recommend',self.plan,self.owner)
            ask.assert_not_called()

    def test_stale_draft(self):
        self.assign()
        data = self.packet()
        def complete(*args,**kwargs):
            self.call('/advance',dict(id=1,revision=0,action='review',result='Done'),self.staff)
            return 'Too late'
        with patch.object(server,'ask',side_effect=complete):
            self.assertEqual(self.call('/department-draft',data,self.owner)['error'],'changed')
        self.assertNotIn('draft',self.items(self.staff)[0])
        self.assertEqual(self.call('/usage',dict(days=0),self.owner)['totals']['calls'],1)

    def test_report_versions(self):
        mid = self.assign()
        self.call('/advance',dict(id=1,revision=0,action='review',result='Only submitted'),self.staff)
        with patch.object(server,'ask',return_value='[{"id":2,"quote":"Verified","question":"What next?"}]') as ask:
            with self.assertRaisesRegex(ValueError,'noevidence'):
                self.call('/brief',dict(self.plan,mission=mid,versions=[[1,1],[2,0]]),self.owner)
            ask.assert_not_called()
            self.call('/advance',dict(id=2,revision=0,action='review',result='Verified'),self.owner)
            self.call('/advance',dict(id=2,revision=1,action='accepted'),self.owner)
            self.call('/brief',dict(self.plan,mission=mid,versions=[[1,1],[2,2]]),self.owner)
            self.assertNotIn('Only submitted',str(ask.call_args))
            self.assertFalse(self.call('/missions',{},self.staff)['reports'])
            self.assertIn(mid,self.call('/missions',{},self.owner)['reports'])
            self.call('/advance',dict(id=1,revision=1,action='accepted'),self.owner)
            self.assertFalse(self.call('/missions',{},self.owner)['reports'])
            self.call('/brief',dict(self.plan,mission=mid,versions=[[1,2],[2,2]]),self.owner)
            self.assertIn('Only submitted',str(ask.call_args))

    def test_exact_quote(self):
        source = [dict(id=2,result='No evidence that profit rose. Sales fell.')]
        for key,phrase in [(2,'profit rose.'),(3,'Sales fell.'),(2,'Sales jumped.')]:
            answer = json.dumps([dict(id=key,quote=phrase)])
            self.assertIsNone(orchestration.grounded_brief(answer,source,'en'))
        self.assertEqual(orchestration.grounded_brief(
            '[{"id":2,"quote":"Sales fell.","question":"100% complete."}]',source,'en'),'#2 · «Sales fell.»')

    def test_lead_and_workload(self):
        self.assign()
        person = dict(self.user,name='Second',email='another@example.org',role='Employee',dept='Sales')
        ticket = self.call('/invite',person,self.owner)['ticket']
        self.call('/join',dict(person,token=ticket))
        def candidate():
            return self.call('/recommend',dict(self.plan,mode='local'),self.owner)['rows'][0]
        self.assertEqual(candidate()['actor'],person['email'])
        lead = self.limit['email']
        self.call('/member',dict(email=lead,dept='Sales',role='Department Head'),self.owner)
        self.call('/department',dict(name='Sales',lead=lead,agent='Lead'),self.owner)
        self.assertTrue(candidate()['lead'])
        self.assertEqual(candidate()['actor'],lead)
        self.call('/access',dict(email=lead,suspended=True),self.owner)
        self.assertEqual(candidate()['actor'],person['email'])
