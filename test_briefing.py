import unittest

import test_coordination


class BriefingTests(unittest.TestCase):
    setUp = test_coordination.CoordinationTests.setUp
    call = test_coordination.CoordinationTests.call
    request = test_coordination.CoordinationTests.request
    assign = test_coordination.CoordinationTests.assign

    def test_follow_up(self):
        mission = self.assign()
        item = self.call('/state',{},self.staff)['notices'][0]
        self.assertIsNone(item['stamp'])
        remind = dict(id=item['id'],revision=0)
        for path in ('/remind','/briefing','/checkpoint'):
            with self.assertRaises(ValueError):
                self.call(path,remind,self.staff)
        self.call('/remind',remind,self.owner)
        self.assertTrue(self.call('/state',{},self.staff)['notices'][0]['stamp'])
        self.call('/advance',dict(remind,action='review',result='Done'),self.staff)
        self.assertFalse(self.call('/state',{},self.staff)['notices'])
        with self.assertRaises(ValueError):
            self.call('/remind',remind,self.owner)
        header = 'department,branch,metric,unit,period,value,target,goal\n'
        self.call('/import',dict(csv=header+'Sales,A,Queue,min,2026-01-01,18,15,down'),self.owner)
        week = self.call('/briefing',dict(days=7),self.owner)
        self.assertEqual(len(week['tasks']),2)
        point = week['latest'][0]
        self.assertEqual(point['status'],'miss')
        self.call('/checkpoint',dict(mission=mission,id=point['id'],review='2026-01-08'),self.owner)
        self.assertEqual(self.call('/briefing',{},self.owner)['outcomes'][0]['status'],'unknown')
        self.call('/import',dict(csv=header+'Sales,A,Queue,min,2026-01-08,14,12,down'),self.owner)
        outcome = self.call('/briefing',{},self.owner)['outcomes'][0]
        self.assertEqual(outcome['status'],'met')
        self.assertEqual(outcome['follow']['line'],2)
        with self.assertRaises(ValueError):
            self.call('/briefing',dict(days=2),self.owner)
        self.call('/member',dict(role='Department Head',dept='Sales',email=self.limit['email']),self.owner)
        head = self.call('/login',dict(self.user,email=self.limit['email']))['cookie']
        report = self.call('/briefing',{},head)
        self.assertIsNone(report['usage'])
        self.assertEqual(report['outcomes'],[])
        self.assertNotIn('payroll',str(report))
