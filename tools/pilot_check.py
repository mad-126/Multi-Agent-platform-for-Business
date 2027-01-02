"""Isolated pilot exercise. Requires cryptography, optional Playwright and local Chrome."""
import argparse
import concurrent.futures
import ipaddress
import json
import os
import secrets
import shutil
import socket
import ssl
import subprocess
import sys
import tempfile
import threading
import time
from datetime import UTC, datetime, timedelta
from http.client import HTTPSConnection
from pathlib import Path

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec


def certificate(root):
    key = ec.generate_private_key(ec.SECP256R1())
    name = x509.Name([x509.NameAttribute(x509.NameOID.COMMON_NAME,'localhost')])
    now = datetime.now(UTC)
    cert = (x509.CertificateBuilder().subject_name(name).issuer_name(name)
            .public_key(key.public_key()).serial_number(x509.random_serial_number())
            .not_valid_before(now-timedelta(minutes=1)).not_valid_after(now+timedelta(hours=1))
            .add_extension(x509.SubjectAlternativeName([x509.DNSName('localhost'),x509.IPAddress(ipaddress.ip_address('127.0.0.1'))]),False)
            .sign(key,hashes.SHA256()))
    (root/'cert.pem').write_bytes(cert.public_bytes(serialization.Encoding.PEM))
    (root/'key.pem').write_bytes(key.private_bytes(serialization.Encoding.PEM,
        serialization.PrivateFormat.PKCS8,serialization.NoEncryption()))
    (root/'sql.key').write_text(secrets.token_hex(32))


def exercise(root,port,token,browser):
    ctx = ssl.create_default_context(cafile=str(root/'cert.pem'))
    origin = f'https://127.0.0.1:{port}'
    def call(path,cookie='',**body):
        conn = HTTPSConnection('127.0.0.1',port,context=ctx,timeout=40)
        try:
            conn.request('POST','/'+path,json.dumps(body),{'Content-Type':'application/json',
                         'Cookie':cookie,'Origin':origin})
            r = conn.getresponse()
            result = json.loads(r.read())
            assert r.status==200 and 'error' not in result,(path,r.status,result.get('error'))
            if r.getheader('Set-Cookie'):
                assert 'Secure' in r.getheader('Set-Cookie')
                return r.getheader('Set-Cookie').split(';')[0]
            return result
        finally:
            conn.close()

    depts = ['Sales','Finance','HR','Marketing','Operations']
    password = secrets.token_urlsafe(24)
    owner = call('setup',name='Pilot Owner',email='owner@example.org',company='Demo',
        password=password,departments=depts,setupToken=token,
        agents=[dict(name=d,dept=d,instruction='Check totals') for d in depts])
    for provider in ('Company','Ollama','Test'):
        call('route',owner,name=provider,provider=provider,model='simulation')
    accounts = []
    for i in range(50):
        email = f'p{i}@example.org'
        dept = depts[i%5]
        ticket = call('invite',owner,email=email,dept=dept,role='Employee')['ticket']
        sid = call('join',email=email,password=password,name='Pilot '+str(i),token=ticket)
        if i%10==9:
            print('Joined',i+1,flush=True)
        accounts.append((sid,email,dept))
    print('50 employees, 5 departments, 3 provider configurations',flush=True)
    for dept in depts:
        call('upload',owner,title=dept,scope='private',note='Synthetic '+dept)
    call('assign',owner,ref='pilot',approved=True,due='2026-01-01',goal='Check targets',
         rows=[dict(actor=e,dept=d,task='Review '+d) for _,e,d in accounts[:5]])
    barrier = threading.Barrier(20,timeout=45)
    def worker(index):
        sid,email,dept = accounts[index]
        barrier.wait()
        state = call('state',sid)
        assert state['departments']==[dept] and state['me']['email']==email
        assert not call('library',sid)['docs']
        tasks = call('missions',sid)['items']
        assert len(tasks)==int(index<5)
        if tasks:
            assert tasks[0]['actor']==email
            call('advance',sid,id=tasks[0]['id'],revision=0,action='review',result='Verified '+dept)
        else:
            call('personal',sid,name='Trial',route='Test',instruction='Draft')
    start = time.perf_counter()
    with concurrent.futures.ThreadPoolExecutor(20) as pool:
        list(pool.map(worker,range(20)))
    print('20 concurrent clients, 80 HTTPS calls in %.2fs'%(time.perf_counter()-start),flush=True)
    for task in call('missions',owner)['items']:
        assert task['state']=='review'
        call('advance',owner,id=task['id'],revision=1,action='accepted')
    report = call('briefing',owner,days=7)
    assert len(report['tasks'])==5 and all(t['state']=='accepted' for t in report['tasks'])
    print('Five submissions accepted and included in weekly summary',flush=True)
    if browser:
        check_ui(origin,owner,accounts[0][0])


def check_ui(origin,owner,staff):
    from playwright.sync_api import sync_playwright
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome',headless=True)
        for sid in (owner,staff):
            context = browser.new_context(ignore_https_errors=True)
            context.add_cookies([dict(name='yrval',value=sid.split('=',1)[1],url=origin,secure=True)])
            page = context.new_page()
            errors = []
            page.on('pageerror',lambda e:errors.append(str(e)))
            page.set_default_timeout(6000)
            page.goto(origin)
            if sid==owner:
                page.locator('#structure').click()
                assert page.locator('.orgTree').inner_text().count('Pilot ')==51
                page.set_viewport_size(dict(width=390,height=844))
                assert page.locator('.orgTree .unitName:visible').count()==5
                page.set_viewport_size(dict(width=1280,height=900))
            page.locator('#agents').click()
            assert page.locator('.hubCards article').count()==8
            page.locator('#copyAgent0').click()
            page.locator('#cloneSave').click()
            page.locator('#conversation').wait_for()
            page.locator('#gateway').click()
            if sid==owner:
                page.locator('#ruleSubject').wait_for()
            page.locator('#security').click()
            page.locator('#confirmPass').wait_for()
            page.locator('#lang').click()
            page.locator('#confirmPass').wait_for()
            page.locator('#core').click()
            if sid==owner:
                page.locator('#weekPulse').click()
                page.locator('#todayPulse').wait_for()
                page.locator('#repeat1').click()
                assert page.locator('#instructions textarea').count()==5
            page.locator('#missions article').first.wait_for()
            assert not errors,errors
            context.close()
        browser.close()
        print('Chrome UI, owner and employee passed')


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--browser',action='store_true')
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as temp:
        root = Path(temp)
        src = Path(__file__).resolve().parents[1]
        for path in src.glob('*.py'):
            if not path.name.startswith('test_'):
                shutil.copy(path,root)
        shutil.copytree(src/'static',root/'static')
        certificate(root)
        with socket.socket() as sock:
            sock.bind(('127.0.0.1',0))
            port = sock.getsockname()[1]
        token = secrets.token_urlsafe(32)
        env = {k:v for k,v in os.environ.items() if not k.startswith(('AI_','YRVAL_'))}
        env.update(BIND='127.0.0.1',PORT=str(port),YRVAL_CERT='cert.pem',YRVAL_TLS_KEY='key.pem',
            YRVAL_HOST=f'localhost:{port}',YRVAL_SETUP_TOKEN=token,YRVAL_DB_KEY_FILE='sql.key',
            YRVAL_BACKUPS='copies',YRVAL_PROVIDERS=json.dumps({'Test':dict(url='https://example.invalid',key='test')}))
        with subprocess.Popen([sys.executable,'workspace.py'],cwd=root,env=env,stdout=subprocess.PIPE,
                              stderr=subprocess.DEVNULL) as process:
            try:
                assert b'https://' in process.stdout.readline()
                exercise(root,port,token,args.browser)
            finally:
                process.terminate()


if __name__=='__main__':
    main()
