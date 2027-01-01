"""Bounded text import. The parent runs this file in a short-lived process."""
import io
import json
import os
import subprocess
import sys
import zipfile

MAX_BYTES = 5 * 1024 * 1024
MAX_TEXT = 250000


def validate_office(stream):
    with zipfile.ZipFile(stream) as archive:
        entries = archive.infolist()
        if len(entries) > 1600 or sum(e.file_size for e in entries) > 24 * 1024 * 1024:
            raise ValueError('oversize')
        for entry in entries:
            if entry.filename.lower().endswith(('.xml','.rels')):
                xml = archive.read(entry).replace(b'\x00',b'').upper()
                if b'<!DOCTYPE' in xml or b'<!ENTITY' in xml:
                    raise ValueError('invalid')
    stream.seek(0)


def recognize(image):
    from PIL import Image, ImageOps
    if max(image.size)>12000 or image.width*image.height>16000000:
        raise ValueError('oversize')
    image = ImageOps.exif_transpose(image).convert('RGBA')
    white = Image.new('RGB',image.size,'white')
    white.paste(image,mask=image.getchannel('A'))
    white.thumbnail((2500,2500))
    buf = io.BytesIO()
    white.convert('L').save(buf,format='PNG')
    try:
        result = subprocess.run(['tesseract','stdin','stdout','-l','eng+rus'],
            input=buf.getvalue(),capture_output=True,timeout=18,check=True,
            env=dict(os.environ,OMP_THREAD_LIMIT='1'))
    except (OSError,subprocess.SubprocessError):
        raise ValueError('ocr') from None
    if b'Failed loading language' in result.stderr:
        raise ValueError('ocr')
    return result.stdout.decode('utf8')


def sections(ext, raw):
    stream = io.BytesIO(raw)
    if ext == 'txt':
        for n,line in enumerate(raw.decode('utf-8-sig').splitlines(),1):
            yield f'L{n}',line
    elif ext in ('jpg','jpeg','png'):
        from PIL import Image
        with Image.open(stream,formats=['PNG' if ext=='png' else 'JPEG']) as image:
            yield 'OCR · 1',recognize(image)
    elif ext == 'pdf':
        from pypdf import PdfReader
        pdf = PdfReader(stream)
        if pdf.is_encrypted or len(pdf.pages)>150:
            raise ValueError('invalid')
        scans = 0
        for n,page in enumerate(pdf.pages,1):
            text = page.extract_text()
            if text.strip():
                yield f'PDF · {n}',text
                continue
            scans += 1
            if scans>5:
                raise ValueError('scanlimit')
            if scans==1:
                import pypdfium2
                renderer = pypdfium2.PdfDocument(raw)
            sheet = renderer[n-1]
            scale = min(3,2400/max(sheet.get_size()))
            yield f'PDF · {n} · OCR',recognize(sheet.render(scale=scale).to_pil())
    elif ext == 'docx':
        from docx import Document
        from docx.text.paragraph import Paragraph
        validate_office(stream)
        for n,block in enumerate(Document(stream).iter_inner_content(),1):
            if isinstance(block,Paragraph):
                yield f'§{n}',block.text
            else:
                for i,row in enumerate(block.rows,1):
                    yield f'§{n} · R{i}',' | '.join(c.text for c in row.cells)
    elif ext == 'xlsx':
        from openpyxl import load_workbook
        validate_office(stream)
        book = load_workbook(stream,read_only=True,data_only=True,keep_links=False)
        try:
            for sheet in book.worksheets:
                if sheet.sheet_state!='visible':
                    continue
                if (sheet.max_column or 0)>256 or (sheet.max_row or 0)>10000:
                    raise ValueError('oversize')
                for i,row in enumerate(sheet.iter_rows(),1):
                    if i>10000 or len(row)>256:
                        raise ValueError('oversize')
                    values = [f'{c.coordinate}={c.value}' for c in row if c.value is not None]
                    yield f'{sheet.title} · R{i}',' | '.join(values)
        finally:
            book.close()
    else:
        raise ValueError('invalid')


def extract(ext,raw):
    if not raw or len(raw)>MAX_BYTES:
        raise ValueError('oversize')
    chunks = []
    total = 0
    for where,text in sections(ext,raw):
        text = ' '.join(text.replace(chr(0),' ').split())
        total += len(text)
        if total>MAX_TEXT:
            raise ValueError('oversize')
        for pos in range(0,len(text),900):
            chunks.append((where,text[pos:pos+900]))
            if len(chunks)>3000:
                raise ValueError('oversize')
    if not chunks:
        raise ValueError('emptydoc')
    return chunks


if __name__=='__main__':
    try:
        chunks = extract(sys.argv[1],sys.stdin.buffer.read(MAX_BYTES+1))
        print(json.dumps(chunks,ensure_ascii=True))
    except ImportError:
        print('"libraries"')
    except Exception as error:
        print(json.dumps(str(error) if str(error) in ('oversize','emptydoc','ocr','scanlimit') else 'badfile'))
