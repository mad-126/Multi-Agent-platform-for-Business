import io
import shutil
import unittest
from unittest.mock import patch

import server
import test_coordination
from knowledge import parse


class OwnerTests(unittest.TestCase):
    setUp = test_coordination.CoordinationTests.setUp
    call = test_coordination.CoordinationTests.call
    assign = test_coordination.CoordinationTests.assign
    request = test_coordination.CoordinationTests.request
    items = test_coordination.CoordinationTests.items

    def test_activity(self):
        for path in ('/activity','/agent-limit'):
            with self.assertRaisesRegex(ValueError,'denied'):
                self.call(path,{},self.staff)
        self.assign()
        with self.db:
            self.db.execute("""INSERT INTO ai_usage(actor,kind,usd,ok,created)
                VALUES(?,'personal',1,1,datetime('now','-2 days'))""",(self.limit['email'],))
        result = self.call('/activity',{},self.owner)
        self.assertEqual(result['daily']['late'],2)
        self.assertEqual(result['daily']['calls'],0)
        self.assertEqual(self.call('/activity',dict(days=7),self.owner)['legacy']['calls'],1)
        self.assertNotIn('Private',str(result))
        self.assertNotIn('payroll',str(result))
        with self.assertRaises(ValueError):
            self.call('/activity',dict(days=8),self.owner)

    def test_personal_limit(self):
        limit = dict(unit='personal:#'+str(self.id),cap='1')
        self.call('/agent-limit',limit,self.owner)
        def answer(*args,usage,**kwargs):
            usage.update(prompt_tokens=500000,completion_tokens=0)
            return 'ok'
        with patch.object(server,'ask',side_effect=answer) as ask:
            self.call('/chat',self.chat,self.staff)
            self.assign()
            with self.assertRaisesRegex(ValueError,'budget'):
                self.call('/assist',dict(id=1,revision=0,agent=self.id,route=self.route,approved=True),self.staff)
            result = self.call('/activity',{},self.owner)
            self.assertEqual(result['daily']['reached'],1)
            self.assertEqual(result['agents'][-1]['usd'],1)
            self.assertNotIn('Private',str(result))
            self.call('/agent-limit',dict(limit,cap=''),self.owner)
            self.call('/chat',self.chat,self.staff)
            self.assertEqual(ask.call_count,2)

    def test_shared_limits(self):
        self.call('/provider',dict(model='default'),self.owner)
        for key in ('core','team:Lead'):
            limit = dict(unit=key,cap='0')
            self.call('/agent-limit',limit,self.owner)
            with self.assertRaisesRegex(ValueError,'budget'):
                self.call('/run',dict(mode='ai',team=['Lead']),self.staff)
            self.call('/agent-limit',dict(limit,cap=''),self.owner)
        self.call('/agent-limit',dict(limit,cap='5'),self.owner)
        self.call('/agent',dict(old='Lead',name='Fresh',dept='Sales',instruction='Hi'),self.owner)
        with self.assertRaisesRegex(ValueError,'unpriced'):
            self.call('/run',dict(mode='ai',team=['Fresh']),self.owner)

    def test_transfer(self):
        self.assign()
        person = dict(self.user,email='new@example.org',role='Employee',dept='Sales')
        code = self.call('/invite',person,self.owner)['ticket']
        new = self.call('/join',dict(person,token=code))['cookie']
        transfer = dict(id=1,revision=0,actor=person['email'])
        for sid,target in [(self.staff,person['email']),(self.owner,self.user['email'])]:
            with self.assertRaises(ValueError):
                self.call('/transfer',dict(transfer,actor=target),sid)
        self.call('/advance',dict(id=1,revision=0,action='review',result='secret'),self.staff)
        with self.assertRaises(ValueError):
            self.call('/transfer',dict(transfer,revision=1),self.owner)
        self.call('/advance',dict(id=1,revision=1,action='returned',feedback='revise'),self.owner)
        with self.assertRaisesRegex(ValueError,'changed'):
            self.call('/transfer',transfer,self.owner)
        self.call('/access',dict(email=self.limit['email'],suspended=True),self.owner)
        self.call('/transfer',dict(transfer,revision=2),self.owner)
        task = self.items(new)[0]
        self.assertEqual((task['result'],task['feedback'],task['state']),('','','assigned'))
        history = self.call('/missions',{},self.owner)['transfers']
        self.assertEqual(len(history),1)
        self.assertEqual(history[0]['result'],'secret')
        self.assertFalse(self.call('/missions',{},new)['transfers'])
        self.call('/access',dict(email=self.limit['email'],suspended=False),self.owner)
        old = self.call('/login',dict(self.user,email=self.limit['email']))['cookie']
        self.assertFalse(self.items(old))


class ScanTests(unittest.TestCase):
    def test_scan_limit_and_citations(self):
        from pypdf import PdfWriter

        from extract import extract
        writer = PdfWriter()
        for _ in range(6):
            writer.add_blank_page(80,80)
        buf = io.BytesIO()
        writer.write(buf)
        with patch('extract.recognize',return_value='Test'):
            with self.assertRaisesRegex(ValueError,'scanlimit'):
                extract('pdf',buf.getvalue())

    def test_ocr_missing(self):
        from PIL import Image

        from extract import extract
        buf = io.BytesIO()
        Image.new('RGB',(90,90),'white').save(buf,format='PNG')
        with patch('extract.subprocess.run',side_effect=FileNotFoundError):
            with self.assertRaisesRegex(ValueError,'ocr'):
                extract('png',buf.getvalue())

    @unittest.skipUnless(shutil.which('tesseract'),'Tesseract required')
    def test_scans(self):
        from PIL import Image, ImageDraw, ImageFont
        image = Image.new('RGB',(960,210),'white')
        ImageDraw.Draw(image).text((40,60),'Invoice 4729',fill='black',font=ImageFont.load_default(size=72))
        for kind in ('PNG','JPEG','PDF'):
            buf = io.BytesIO()
            image.save(buf,format=kind)
            chunks = parse(kind.lower(),buf.getvalue())
            self.assertIn('OCR',chunks[0][0])
            self.assertIn('4729',chunks[0][1])

    def test_invalid_image(self):
        with self.assertRaisesRegex(ValueError,'badfile'):
            parse('png',b'no image')

