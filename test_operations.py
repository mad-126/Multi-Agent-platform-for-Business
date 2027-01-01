import unittest
from unittest.mock import patch
from contextlib import closing
import sqlite3

import operations as ops
import server
import workspace


class ReviewTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(':memory:')
        self.db.row_factory = sqlite3.Row
        self.db.executescript(ops.SCHEMA)
        self.addCleanup(self.db.close)
        self.org = dict(departments=['Sales','Support'])
        self.owner = dict(email='lead@example.org',dept='Sales',role='Owner')
        self.sales = dict(email='sales@example.org',dept='Sales',role='Department Head')
        self.week = {k:dict(file=k,csv=(server.STATIC/k).read_text('utf8')) for k in ('week1.csv','week2.csv')}
        self.action = dict(id=4,request='id1',task='Add coverage',owner='Jo',
                           due='2026-12-18',review='2026-12-21')

    def op(self,path,payload=None,user=None):
        with self.db:
            return ops.handle(self.db,path,payload or {},self.org,user or self.owner)

    def test_isolated_demo(self):
        for week in [11,12]:
            with closing(sqlite3.connect(':memory:')) as demo:
                demo.row_factory=sqlite3.Row
                demo.executescript(ops.SCHEMA)
                self.assertEqual(len(ops.demo(demo,week)['series']),4)
        self.assertEqual(self.op('/ledger')['series'],[])

    def test_two_weeks(self):
        w=self.week['week1.csv']
        self.assertEqual(self.op('/preview',w)['added'],4)
        self.assertEqual(self.op('/import',w)['added'],4)
        self.assertEqual(self.op('/import',w)['added'],0)
        self.op('/decision',self.action)
        self.op('/decision',self.action)
        self.op('/complete',dict(id=1))
        self.assertEqual(self.op('/ledger')['actions'][0]['outcome'],'unknown')
        self.op('/import',self.week['week2.csv'])
        actions=self.op('/ledger')['actions']
        self.assertEqual(len(actions),1)
        self.assertTrue(actions[0]['done'])
        self.assertEqual((actions[0]['actual'],actions[0]['outcome']),(14,'met'))

    def test_conflict(self):
        w=self.week['week1.csv']
        self.op('/import',w)
        with self.assertRaisesRegex(ValueError,'conflict'):
            self.op('/import',dict(w,csv=w['csv'].replace(',43,',',41,')))
        self.assertEqual(len(self.op('/ledger')['events']),4)

    def test_bad_number_names_the_row(self):
        w=self.week['week1.csv']
        self.op('/import',w)
        bad=dict(w,csv=w['csv'].replace(',18,15,',',18x,15,'))
        with self.assertRaises(ops.Cell) as caught:
            self.op('/preview',bad)
        self.assertEqual((caught.exception.line,caught.exception.field),(5,'value'))
        self.assertNotIn('18x',str(caught.exception))
        bad=dict(w,csv=w['csv'].replace(',45,48,',',45,4x8,'))
        with self.assertRaises(ops.Cell) as caught:
            self.op('/import',bad)
        self.assertEqual((caught.exception.line,caught.exception.field),(2,'target'))
        self.assertEqual(len(self.op('/ledger')['events']),4)

    def test_department_scope(self):
        w=self.week['week1.csv']
        with self.assertRaisesRegex(ValueError,'denied'):
            self.op('/import',w,self.sales)
        self.op('/import',w)
        self.op('/decision',self.action)
        for path,data in [('/decision',self.action),('/complete',dict(id=1))]:
            with self.assertRaisesRegex(ValueError,'denied'):
                self.op(path,data,self.sales)
        view=self.op('/ledger',user=self.sales)
        self.assertEqual((len(view['series']),view['actions'],len(view['events'])),(1,[],2))
        with self.assertRaisesRegex(ValueError,'denied'):
            self.op('/decision',dict(self.action,id=1),dict(self.sales,role='Employee'))

    def test_target_snapshot_and_branch(self):
        self.op('/import',self.week['week1.csv'])
        self.op('/decision',self.action)
        csv=self.week['week2.csv']['csv'].replace(',14,15,',',17,20,')
        self.op('/import',dict(csv=csv.replace('Central','West')))
        self.assertEqual(self.op('/ledger')['actions'][0]['outcome'],'unknown')
        self.op('/import',dict(csv=csv))
        self.assertEqual(self.op('/ledger')['actions'][0]['outcome'],'miss')

    def test_missing_and_zero(self):
        csv=self.week['week1.csv']['csv'].replace(',18,15,',',,15,').replace(',12,15,',',0,15,')
        self.op('/import',dict(csv=csv))
        a,b=self.op('/ledger')['series'][1]
        self.assertEqual(a['status'],'met')
        self.assertEqual(b['status'],'unknown')
        with self.assertRaisesRegex(ValueError,'target'):
            self.op('/decision',self.action)

    def test_partial(self):
        def answer(role,*args):
            if 'Sales' in role:
                raise TimeoutError()
            return 'ok'
        with patch.object(server,'ENDPOINT','http://localhost'),patch.object(server,'ask',answer):
            out=server.run(dict(mode='ai',csv='',lang='en',prompt='Compare',approved=True,
                                team=['Sales','Support']),'test')
        self.assertTrue(out['reports'][0]['failed'])
        self.assertEqual(out['reports'][1]['result'],'ok')
        self.assertIn('Incomplete',out['summary'])
