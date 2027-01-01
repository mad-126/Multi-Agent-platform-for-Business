import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import workspace as app


class WorkspaceTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        for obj, attr, name in [(app, 'DB', 'app'), (app.core, 'DB', 'legacy')]:
            override = patch.object(obj, attr, Path(temp.name) / name)
            override.start()
            self.addCleanup(override.stop)
        self.db = app.connect()
        self.addCleanup(self.db.close)
        self.user = dict(email='user@example.org', name='Example', password='test-account-only')
        self.initial = dict(self.user, company='Sample', departments=['Sales'],
                            agents=[dict(name='Lead', dept='Sales', instruction='Analyze')])
        self.owner = self.call('/setup', self.initial)['cookie']

    def call(self, path, data, sid=''):
        with self.db:
            return app.dispatch(self.db, path, data, sid)

    def test_setup_locked(self):
        with self.assertRaises(ValueError):
            self.call('/setup', self.initial)
        self.assertNotIn('history', self.call('/state', {}))

    def test_session(self):
        sid = self.call('/login', self.user)['cookie']
        self.assertEqual(self.call('/state', {}, sid)['me']['role'], 'Owner')
        self.call('/logout', {}, sid)
        self.assertNotIn('me', self.call('/state', {}, sid))

    def test_invite(self):
        person = dict(self.user, email='staff@example.org', role='Employee', dept='Sales')
        code = self.call('/invite', person, self.owner)['ticket']
        with self.assertRaises(ValueError):
            self.call('/join', dict(self.user, token=code))
        staff = self.call('/join', dict(person, token=code))['cookie']
        with self.assertRaises(ValueError):
            self.call('/join', dict(person, token=code))
        for path in ['/invite','/role','/provider','/agent']:
            with self.assertRaisesRegex(ValueError,'denied'):
                self.call(path, person, staff)
        self.call('/run',dict(mode='local', csv=(app.core.STATIC/'sample.csv').read_text('utf8'),
                              team=['Sales'],prompt='Test'),self.owner)
        self.assertEqual(self.call('/state',{},staff)['history'],[])
        self.assertEqual(len(self.call('/state',{},self.owner)['history']),1)

    def test_revocation(self):
        person = dict(self.user,email='guest@example.org',role='Guest',dept='Sales')
        token = self.call('/invite',person,self.owner)['ticket']
        self.call('/revoke',person,self.owner)
        with self.assertRaisesRegex(ValueError,'ticket'):
            self.call('/join',dict(person,token=token))

    def test_custom_permissions(self):
        self.call('/role',dict(name='Analyst',permissions=['run']),self.owner)
        self.assertEqual(self.call('/state',{},self.owner)['roles']['Analyst'],['run'])
        with self.assertRaises(ValueError):
            self.call('/role',dict(name='Analyst',permissions=['settings']),self.owner)

