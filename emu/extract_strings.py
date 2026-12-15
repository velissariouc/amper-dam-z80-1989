"""Βγάζει όλα τα μηνύματα (WRITE/PRINT/MOVES/STRING) των πηγών, όπως εμφανίζονται (ELOT 927 -> ελληνικά).

Χρησιμοποιείται για τον πίνακα μεταφράσεων του εξομοιωτή (web/i18n.js).
"""
import pathlib
import re
import sys

ELOT = 'ΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩ'
SRC = pathlib.Path(__file__).resolve().parent.parent
MODS = ['DAMC', 'INI', 'RAM', 'LEV', 'USE', 'CRX', 'CTX', 'MAN', 'PARAME', 'M6', 'P', 'REFRES', 'SCREEN', 'CONS']


def show(s: str) -> str:
    return ''.join(ELOT[ord(c) - 0x61] if 'a' <= c <= 'x' else c for c in s)


def main() -> None:
    sys.stdout.reconfigure(encoding='utf-8')
    seen = []
    for m in MODS:
        text = (SRC / f'{m}.MAC').read_bytes().split(b'\x1a')[0].decode('cp437')
        for ln in text.splitlines():
            code = ln.split(';')[0]
            if not re.search(r'(?i)\b(WRITE|PRINT|MOVES|STRING|DEFM)\b', code):
                continue
            for s in re.findall(r"'([^']{3,})'", code):
                g = show(s).strip()
                if len(re.sub(r'[^A-ZΑ-Ω]', '', g)) >= 3 and g not in seen:
                    seen.append(g)
    for g in seen:
        print(g)


if __name__ == '__main__':
    main()
