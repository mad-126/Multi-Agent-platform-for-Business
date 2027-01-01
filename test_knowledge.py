import base64
import io
import unittest
import zipfile
from unittest.mock import patch

import knowledge
import server
import test_personal


class KnowledgeTests(unittest.TestCase):
    setUp = test_personal.PersonalTests.setUp
    call = test_personal.PersonalTests.call

    def add(self, scope='private', text='Ответ клиенту за 15 минут.', sid=None):
        return self.call('/upload',dict(scope=scope,title='Policy',note=text),sid or self.owner)['id']

    def ask(self, refs, **params):
        data = dict(refs=refs,model='Fast',question='Срок?',route=self.route,approved=True)
        return self.call('/consult',dict(data,**params),self.owner)

    def test_scopes(self):
        self.add('company')
        self.add('department',text='Sales only')
        self.add('private',text='Personal staff',sid=self.staff)
        self.add('private',text='Owner only')
        self.assertNotIn('Personal staff',str(self.call('/find',{},self.owner)))
        self.assertNotIn('Owner only',str(self.call('/find',{},self.staff)))
        with self.assertRaises(ValueError):
            self.add('company',sid=self.staff)
        with self.assertRaises(ValueError):
            self.call('/forget',dict(id=1),self.staff)
        with self.db:
            self.db.execute("UPDATE people SET dept='Other' WHERE email=?", (self.limit['email'],))
        result = self.call('/find',{},self.staff)
        self.assertEqual(result['total'],2)
        self.assertNotIn('Sales only',str(result))
        self.assertEqual(self.call('/find',dict(query='КЛИЕНТ'),self.staff)['total'],1)
        with patch.object(server,'ask') as ask:
            with self.assertRaises(ValueError):
                self.ask(['d3'])
            with self.assertRaises(ValueError):
                self.call('/consult',dict(agent=self.id,refs=['d2'],model='Fast',
                          route=self.route,approved=True,question='test'),self.staff)
            ask.assert_not_called()

    def test_selected_only(self):
        self.add(text='Approved excerpt\nDo not share this')
        with patch.object(server,'ask',side_effect=['15 [1]','15 [3]','15']) as ask:
            self.assertTrue(self.ask(['d1'])['verifiedNumbers'])
            self.assertNotIn('Do not share',str(ask.call_args))
            self.assertNotIn('Policy',str(ask.call_args))
            self.assertFalse(self.ask(['d1'])['verifiedNumbers'])
            self.assertFalse(self.ask(['d1'])['verifiedNumbers'])
            for params in [dict(approved=False),dict(route={})]:
                with self.assertRaises(ValueError):
                    self.ask(['d1'],**params)
            self.assertEqual(ask.call_count,3)
        self.assertNotIn('Approved excerpt',str(self.call('/state',{},self.owner)['usage']))

    def test_removed_source(self):
        doc = self.add()
        with self.assertRaisesRegex(ValueError,'exists'):
            self.add()
        self.call('/forget',dict(id=doc),self.owner)
        self.add(text='replacement')
        with patch.object(server,'ask') as ask, self.assertRaisesRegex(ValueError,'changed'):
            self.ask(['d1'])
        ask.assert_not_called()

    def test_accepted_work(self):
        data = dict(ref='sample',approved=True,goal='Service',due='2027-01-05',
                    rows=[dict(actor=self.user['email'],task='Check total')])
        self.call('/assign',data,self.owner)
        self.call('/advance',dict(id=1,revision=0,action='review',result='42 units'),self.owner)
        self.assertFalse(self.call('/find',{},self.owner)['hits'])
        self.call('/advance',dict(id=1,revision=1,action='accepted'),self.owner)
        self.assertEqual(self.call('/find',dict(doc='accepted'),self.owner)['hits'][0]['ref'],'t1')
        self.assertFalse(self.call('/find',{},self.staff)['hits'])

    def test_bad_files(self):
        for name,raw in [('file.pdf',b'not a PDF'),('file.xls',b'old'),('file.txt',b'  ')]:
            with self.assertRaises(ValueError):
                self.call('/upload',dict(scope='private',title=name,file=base64.b64encode(raw).decode()),self.owner)
        data = io.BytesIO()
        with zipfile.ZipFile(data,'w') as archive:
            archive.writestr('bad.xml',b'<!DOCTYPE test>')
        with self.assertRaises(ValueError):
            knowledge.parse('docx',data.getvalue())
        self.assertFalse(self.call('/library',{},self.owner)['docs'])

    def test_office(self):
        from docx import Document
        from openpyxl import Workbook
        doc = Document()
        doc.add_paragraph('Договор')
        doc.add_table(rows=1,cols=1).cell(0,0).text='Поставка'
        buf = io.BytesIO()
        doc.save(buf)
        parts = knowledge.parse('docx',buf.getvalue())
        self.assertEqual(parts[1],['§2 · R1','Поставка'])
        book = Workbook()
        book.active.append(['Budget',0,45])
        book.create_sheet('Internal').sheet_state='hidden'
        book['Internal'].append(['Private'])
        buf = io.BytesIO()
        book.save(buf)
        self.assertEqual(knowledge.parse('xlsx',buf.getvalue()),[['Sheet · R1','A1=Budget | B1=0 | C1=45']])

    def test_pdf(self):
        from pypdf import PdfWriter
        from pypdf.generic import DictionaryObject, NameObject, DecodedStreamObject
        writer = PdfWriter()
        page = writer.add_blank_page(500,500)
        font = DictionaryObject({NameObject('/Type'):NameObject('/Font'),
            NameObject('/Subtype'):NameObject('/Type1'),NameObject('/BaseFont'):NameObject('/Helvetica')})
        page[NameObject('/Resources')] = DictionaryObject({
            NameObject('/Font'):DictionaryObject({NameObject('/F1'):font})})
        stream = DecodedStreamObject()
        stream.set_data(b'BT /F1 14 Tf 50 350 Td (Policy 15) Tj ET')
        page.replace_contents(stream)
        buf = io.BytesIO()
        writer.write(buf)
        self.assertEqual(knowledge.parse('pdf',buf.getvalue()),[['PDF · 1','Policy 15']])
