"""Daily SQLite snapshots, verified restore to a fresh file and opt-in retention."""
import json
import logging
import os
import threading
import time
from contextlib import closing
from datetime import UTC, datetime
from pathlib import Path

import pilot


def snapshot(source,target):
    source,target = Path(source),Path(target)
    target.parent.mkdir(mode=0o700,parents=True,exist_ok=True)
    fd = os.open(target,os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600)
    os.close(fd)
    try:
        with closing(pilot.connect(source.resolve().as_uri()+'?mode=ro',uri=True)) as src, \
                closing(pilot.connect(target)) as dst:
            if not src.execute("SELECT 1 FROM sqlite_master WHERE name='org'").fetchone():
                raise ValueError('Not a YRVAL workspace')
            src.backup(dst)
            if dst.execute('PRAGMA integrity_check').fetchall()!=[('ok',)]:
                raise ValueError('Snapshot check failed')
            dst.execute('DELETE FROM sessions')
            dst.execute('DELETE FROM tickets')
            dst.execute('UPDATE factors SET pending=NULL,pending_until=NULL')
            dst.commit()
    except Exception:
        target.unlink(missing_ok=True)
        raise


def maintain(path,folder):
    with closing(pilot.connect(path,timeout=10)) as db,db:
        row = db.execute('SELECT body FROM org').fetchone()
        if not row:
            return
        days = json.loads(row[0]).get('retention')
        if days in (30,90,365):
            for table in ('personal_turns','audit','conversation_turns'):
                if db.execute('SELECT 1 FROM sqlite_master WHERE name=?',(table,)).fetchone():
                    db.execute(f"DELETE FROM {table} WHERE created<datetime('now',?)",(f'-{days} days',))
        db.execute('DELETE FROM sessions WHERE expires<=?',(time.time(),))
        db.execute('DELETE FROM tickets WHERE expires<=?',(time.time(),))
        db.execute('DELETE FROM attempts WHERE stamp<?',(time.time()-600,))
    if folder:
        folder = Path(folder)/'yrval-daily'
        name = 'yrval-'+datetime.now(UTC).date().isoformat()+'.sqlite'
        target = folder/name
        if not target.exists():
            temp = folder/(name+'.'+str(time.time_ns())+'.tmp')
            snapshot(path,temp)
            temp.replace(target)
        for old in sorted(folder.glob('yrval-????-??-??.sqlite'))[:-7]:
            if old.is_file() and not old.is_symlink() and old.name[6:16].replace('-','').isdigit():
                old.unlink()


def schedule(path):
    def worker():
        while True:
            try:
                if path.exists():
                    maintain(path,os.getenv('YRVAL_BACKUPS'))
            except Exception:
                logging.exception('Workspace maintenance failed')
            time.sleep(3600)
    threading.Thread(target=worker,daemon=True).start()


if __name__=='__main__':
    import argparse
    parser = argparse.ArgumentParser(description='Copy a YRVAL database to a new file without sessions.')
    parser.add_argument('source')
    parser.add_argument('target')
    args = parser.parse_args()
    snapshot(args.source,args.target)
