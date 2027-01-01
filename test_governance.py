import sqlite3
import tempfile
import unittest
from contextlib import closing
from pathlib import Path
from unittest.mock import patch

import pyotp

import maintenance
import test_personal
import workspace


class Governance(unittest.TestCase):
    setUp = test_personal.PersonalTests.setUp
    call = test_personal.PersonalTests.call

    def test_structure(self):
        new = dict(name='Field',parent='Sales',local=True)
        with self.assertRaisesRegex(ValueError,'denied'):
            self.call('/department',new,self.staff)
        self.call('/department',new,self.owner)
        with self.assertRaisesRegex(ValueError,'cycle'):
            self.call('/department',dict(name='Sales',parent='Field'),self.owner)
        target = self.limit['email']
        self.call('/member',dict(email=target,dept='Field',role='Department Head'),self.owner)
        self.call('/department',dict(new,lead=target),self.owner)
        self.assertNotIn('me',self.call('/state',{},self.staff))
        sid = self.call('/login',dict(self.user,email=target))['cookie']
        state = self.call('/state',{},sid)
        self.assertEqual(state['unit']['lead'],target)
        self.assertNotIn('units',state)
        self.assertEqual(state['departments'],['Field'])
        self.assertEqual(state['routes'],[])
        with patch('server.ask') as ask,self.assertRaises(ValueError):
            self.call('/chat',self.chat,sid)
        ask.assert_not_called()
        with self.assertRaises(ValueError):
            self.call('/member',dict(email=self.user['email'],dept='Field',role='Guest'),self.owner)

    def test_mfa(self):
        data = dict(password=self.user['password'])
        secret = self.call('/factor-start',data,self.owner)['secret']
        with patch('governance.time.time',return_value=1800000000):
            code = pyotp.TOTP(secret).at(1800000000)
            # Clock used by sessions must stay within the login lifetime.
            self.db.execute('UPDATE sessions SET expires=1900000000')
            self.db.execute('UPDATE factors SET pending_until=1900000000')
            self.db.commit()
            self.call('/factor-enable',dict(data,otp=code),self.owner)
            for login in (self.user,dict(self.user,otp=code)):
                with self.assertRaisesRegex(ValueError,'credentials'):
                    self.call('/login',login)
        with patch('governance.time.time',return_value=1800000030):
            code = pyotp.TOTP(secret).at(1800000030)
            sid = self.call('/login',dict(self.user,otp=code))['cookie']
            security = self.call('/security',{},sid)
            self.assertTrue(security['enabled'])
            self.assertNotIn(secret,str(security))

    def test_recovery_and_sessions(self):
        sid = self.call('/login',self.user)['cookie']
        info = self.call('/security',{},self.owner)
        old = next(s for s in info['sessions'] if not s['current'])
        with self.assertRaises(ValueError):
            self.call('/sessions-end',old,self.staff)
        self.call('/sessions-end',old,self.owner)
        self.assertNotIn('me',self.call('/state',{},sid))
        key = self.call('/recovery-key',self.user,self.owner)['key']
        reset = dict(self.user,password='long-test-pass-2',recovery=key)
        self.call('/recover',reset)
        self.assertNotIn('me',self.call('/state',{},self.owner))
        with self.assertRaisesRegex(ValueError,'credentials'):
            self.call('/recover',reset)
        self.assertTrue(self.call('/login',reset)['cookie'])

    def test_throttle(self):
        for _ in range(6):
            with self.assertRaises(ValueError):
                self.call('/login',dict(self.user,password='bad'))
        with self.assertRaisesRegex(ValueError,'slowdown'):
            self.call('/login',self.user)

    def test_retention_and_snapshots(self):
        self.call('/retention',dict(days=30),self.owner)
        with self.db:
            self.db.execute("INSERT INTO personal_turns(agent,created) VALUES(?,datetime('now','-31 days'))",(self.id,))
        with tempfile.TemporaryDirectory() as folder:
            maintenance.maintain(workspace.DB,folder)
            saved = next(Path(folder).rglob('*.sqlite'))
            restored = Path(folder)/'copy.db'
            maintenance.snapshot(saved,restored)
            with self.assertRaises(FileExistsError):
                maintenance.snapshot(saved,restored)
            with closing(sqlite3.connect(restored)) as db:
                self.assertEqual(db.execute('SELECT count(*) FROM people').fetchone()[0],2)
                for table in ('sessions','personal_turns'):
                    self.assertEqual(db.execute(f'SELECT count(*) FROM {table}').fetchone()[0],0)
