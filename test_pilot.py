import os
import secrets
import sqlite3
import unittest
from contextlib import closing
from unittest.mock import patch

import pyotp
import pytest
import sqlcipher3

import maintenance
import pilot
import test_personal
import workspace


class PilotTests(unittest.TestCase):
    setUp = test_personal.PersonalTests.setUp
    call = test_personal.PersonalTests.call

    def test_policy(self):
        for sid in (self.staff,self.owner):
            with self.assertRaises(ValueError):
                self.call('/mfa-policy',dict(enabled=True),sid)
        def enroll(sid):
            secret = self.call('/factor-start',self.user,sid)['secret']
            self.call('/factor-enable',dict(self.user,otp=pyotp.TOTP(secret).now()),sid)
        enroll(self.owner)
        self.call('/mfa-policy',dict(enabled=True),self.owner)
        self.assertEqual(self.call('/state',{},self.staff),dict(enroll=True,setup=False))
        with self.assertRaises(ValueError):
            self.call('/security',{},self.staff)
        enroll(self.staff)
        self.assertTrue(self.call('/security',{},self.staff)['enabled'])
        self.assertTrue(self.call('/security',{},self.owner)['checks']['enrolled'])
        with self.assertRaises(ValueError):
            self.call('/factor-disable',self.user,self.staff)


def test_pilot(tmp_path,monkeypatch):
    monkeypatch.setattr(workspace,'DB',tmp_path/'app')
    with patch.dict(os.environ,{},clear=True):
        pilot.validate('localhost')
        with pytest.raises(ValueError):
            pilot.validate('0.0.0.0')
        token = secrets.token_urlsafe(32)
        file = tmp_path/'key'
        file.write_text(secrets.token_hex(32))
        os.environ.update(YRVAL_DB_KEY_FILE=str(file),YRVAL_SETUP_TOKEN=token,
                          YRVAL_BACKUPS=str(tmp_path),YRVAL_CERT='cert',YRVAL_TLS_KEY='key',YRVAL_HOST='test')
        pilot.validate('0.0.0.0')
        with closing(workspace.connect()) as db,db:
            data = dict(company='Test',name='Owner',email='test@example.org',password='example-password',
                        departments=['Sales'],agents=[dict(name='Lead',dept='Sales',instruction='Help')])
            with pytest.raises(ValueError):
                workspace.dispatch(db,'/setup',data,'')
            sid = workspace.dispatch(db,'/setup',dict(data,setupToken=token),'',device='Test browser')['cookie']
            assert workspace.dispatch(db,'/security',{},sid)['sessions'][0]['device']=='Test browser'
        maintenance.maintain(workspace.DB,tmp_path)
        restored = tmp_path/'restored'
        maintenance.snapshot(next(tmp_path.rglob('*.sqlite')),restored)
        for path in (workspace.DB,restored):
            with closing(sqlite3.connect(path)) as db,pytest.raises(sqlite3.DatabaseError):
                db.execute('SELECT * FROM org')
        with closing(pilot.connect(restored)) as db:
            assert db.execute('SELECT name FROM people').fetchone()[0]=='Owner'
            for table in ('sessions','devices','tickets'):
                assert not db.execute('SELECT * FROM '+table).fetchone()
        file.write_text(secrets.token_hex(32))
        with pytest.raises(sqlcipher3.DatabaseError):
            pilot.connect(restored)
        file.write_text('invalid')
        with pytest.raises(ValueError):
            pilot.connect(restored)
