"""Deployment checks and encrypted SQLite connections for a single company."""
import os
import re
import secrets
import sqlite3
from pathlib import Path

import sqlcipher3


def encrypted():
    return bool(os.getenv('YRVAL_DB_KEY_FILE'))


def key():
    value = Path(os.environ['YRVAL_DB_KEY_FILE']).read_text('ascii').strip()
    if not re.fullmatch('[a-fA-F0-9]{64}', value):
        raise ValueError('Expected a 32-byte random key encoded as 64 hex digits')
    return value


def connect(path, **options):
    if not encrypted():
        return sqlite3.connect(path, **options)
    raw = key()
    db = sqlcipher3.connect(str(path), **options)
    try:
        if not db.execute('PRAGMA cipher_version').fetchone():
            raise RuntimeError('SQLCipher required')
        db.execute(f"""PRAGMA key = "x'{raw}'" """)
        db.execute('PRAGMA temp_store=MEMORY')
        db.execute('SELECT count(*) FROM sqlite_master')
        return db
    except Exception:
        db.close()
        raise


def check_token(data):
    expected = os.getenv('YRVAL_SETUP_TOKEN')
    if expected and (not isinstance(data.get('setupToken'), str) or
                     not secrets.compare_digest(expected.encode(),data['setupToken'].encode())):
        raise ValueError('credentials')


def checks():
    return {
        'https': all(os.getenv(k) for k in ('YRVAL_CERT','YRVAL_TLS_KEY','YRVAL_HOST')),
        'encrypted': encrypted(),
        'bootstrap': len(os.getenv('YRVAL_SETUP_TOKEN','')) >= 32,
        'backups': bool(os.getenv('YRVAL_BACKUPS')),
    }


def validate(bind):
    if bind in ('localhost','127.0.0.1'):
        return
    if os.getenv('YRVAL_LOOPBACK_CONTAINER')=='1' and not os.getenv('YRVAL_CERT'):
        return
    missing = [k for k,v in checks().items() if not v]
    if missing:
        raise ValueError('Network deployment requires '+', '.join(missing))
    key()
    folder = Path(os.environ['YRVAL_BACKUPS'])
    folder.mkdir(mode=0o700,parents=True,exist_ok=True)
    if not folder.is_dir() or not os.access(folder,os.W_OK):
        raise ValueError('Backup directory unavailable')
