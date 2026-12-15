"""Μετατρέπει το TEKMHRIWSH_VERIA.md σε PDF.

Χρήση (από οποιονδήποτε φάκελο):
    python make_pdf.py              -> TEKMHRIWSH_VERIA.md -> TEKMHRIWSH_VERIA.pdf
    python make_pdf.py άλλο.md      -> άλλο.pdf

Απαιτεί: Python με τη βιβλιοθήκη markdown (pip install markdown)
         και Microsoft Edge (για την εκτύπωση σε PDF).
Ενδιάμεσο αρχείο: <όνομα>.html στον ίδιο φάκελο (διαγράφεται στο τέλος).
"""
import re
import subprocess
import sys
import pathlib

import markdown

HERE = pathlib.Path(__file__).resolve().parent
EDGE_PATHS = [
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
]

CSS = """
@page { size: A4; margin: 18mm 16mm 18mm 16mm; }
body { font-family: 'Segoe UI', 'Calibri', sans-serif; font-size: 10pt; line-height: 1.4; color: #111; }
h1 { font-size: 18pt; border-bottom: 2px solid #1f4e79; color: #1f4e79; padding-bottom: 4px; }
h2 { font-size: 14pt; color: #1f4e79; border-bottom: 1px solid #bbb; margin-top: 18pt; page-break-after: avoid; }
h3 { font-size: 12pt; color: #2e75b6; page-break-after: avoid; }
h4 { font-size: 10.5pt; page-break-after: avoid; }
table { border-collapse: collapse; margin: 6pt 0; font-size: 9pt; page-break-inside: auto; }
tr { page-break-inside: avoid; }
th, td { border: 1px solid #999; padding: 3px 6px; vertical-align: top; }
th { background: #dde8f3; }
code { font-family: Consolas, 'Courier New', monospace; font-size: 8.8pt; background: #f2f2f2; padding: 0 2px; }
pre { background: #f6f6f6; border: 1px solid #ddd; padding: 6px; font-size: 8.3pt; line-height: 1.2; white-space: pre; overflow: hidden; page-break-inside: avoid; }
pre code { background: none; padding: 0; }
blockquote { border-left: 4px solid #2e75b6; background: #eef4fa; margin: 8pt 0; padding: 4pt 10pt; }
img { max-width: 60%; display: block; margin: 8pt auto; }
hr { border: none; border-top: 1px solid #ccc; }
"""


def fix_markdown(text: str, folder: pathlib.Path) -> str:
    # Εικόνες με <όνομα> -> απόλυτο file:// URL, ώστε να τις βρίσκει ο Edge
    text = re.sub(r'\]\(<([^>]+)>\)',
                  lambda m: '](' + (folder / m.group(1)).resolve().as_uri() + ')', text)
    # Το python-markdown θέλει κενή γραμμή πριν από λίστα και εσοχή 4 διαστημάτων
    lst = re.compile(r'^(\s*)([*-]|\d+\.)\s')
    fixed, in_code = [], False
    for ln in text.split('\n'):
        if ln.startswith('```'):
            in_code = not in_code
        if not in_code:
            m = lst.match(ln)
            if m:
                ind = len(m.group(1))
                if 1 <= ind <= 3:
                    ln = '    ' + ln.lstrip()
                elif 5 <= ind <= 7:
                    ln = '        ' + ln.lstrip()
                prev = fixed[-1] if fixed else ''
                if prev.strip() and not lst.match(prev) and not prev.startswith((' ', '|')):
                    fixed.append('')
        fixed.append(ln)
    return '\n'.join(fixed)


def main() -> None:
    src = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else HERE / 'TEKMHRIWSH_VERIA.md'
    src = src.resolve()
    html_path = src.with_suffix('.html')
    pdf_path = src.with_suffix('.pdf')

    text = fix_markdown(src.read_text(encoding='utf-8'), src.parent)
    body = markdown.markdown(text, extensions=['tables', 'fenced_code', 'sane_lists'])
    title = text.splitlines()[0].lstrip('# ').strip() if text else src.stem
    html_path.write_text(
        f'<!DOCTYPE html><html lang="el"><head><meta charset="utf-8">'
        f'<title>{title}</title><style>{CSS}</style></head><body>{body}</body></html>',
        encoding='utf-8')

    edge = next((p for p in EDGE_PATHS if pathlib.Path(p).exists()), None)
    if not edge:
        sys.exit('Δεν βρέθηκε ο Microsoft Edge. Το HTML είναι στο: ' + str(html_path))
    subprocess.run([edge, '--headless', '--disable-gpu', '--allow-file-access-from-files',
                    '--no-pdf-header-footer', f'--print-to-pdf={pdf_path}', html_path.as_uri()],
                   check=False, stderr=subprocess.DEVNULL)
    html_path.unlink(missing_ok=True)
    if pdf_path.exists():
        print('PDF:', pdf_path, f'({pdf_path.stat().st_size:,} bytes)')
    else:
        sys.exit('Η δημιουργία PDF απέτυχε.')


if __name__ == '__main__':
    main()
