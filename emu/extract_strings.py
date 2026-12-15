"""Βγάζει όλα τα μηνύματα των πηγών (WRITE/PRINT/MOVES/STRING/DEFM).

    python extract_strings.py          -> λίστα όπως εμφανίζονται (ELOT 927 -> ελληνικά)
    python extract_strings.py --tsv    -> «αρχείο<TAB>κυριολεκτικό πηγής<TAB>εμφάνιση», για τον πίνακα en_strings.tsv
"""
import pathlib
import re
import sys

ELOT = 'ΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩ'
SRC = pathlib.Path(__file__).resolve().parent.parent
MODS = ['DAMC', 'INI', 'RAM', 'LEV', 'USE', 'CRX', 'CTX', 'MAN', 'PARAME', 'M6', 'P', 'REFRES', 'SCREEN', 'CONS']


def show(s: str) -> str:
    return ''.join(ELOT[ord(c) - 0x61] if 'a' <= c <= 'x' else c for c in s)


def literals(line: str):
    """Κυριολεκτικά '...' μιας γραμμής, πριν από το σχόλιο (το ';' μέσα σε εισαγωγικά δεν είναι σχόλιο)."""
    out, i, n = [], 0, len(line)
    while i < n:
        c = line[i]
        if c == ';':
            break
        if c == "'":
            j = line.find("'", i + 1)
            if j < 0:
                break
            out.append(line[i + 1:j])
            i = j + 1
            continue
        i += 1
    return out


def is_text(s: str) -> bool:
    return len(re.sub(r'[^A-Za-z]', '', s)) >= 3 and not s.startswith('[')


def main() -> None:
    sys.stdout.reconfigure(encoding='utf-8')
    tsv = '--tsv' in sys.argv
    seen = set()
    for m in MODS:
        text = (SRC / f'{m}.MAC').read_bytes().split(b'\x1a')[0].decode('cp437')
        for ln in text.splitlines():
            if not re.search(r'(?i)\b(WRITE|PRINT|MOVES|STRING|DEFM)\b', ln.split("'")[0]):
                continue
            for s in literals(ln):
                if not is_text(s) or s in seen:
                    continue
                seen.add(s)
                print(f'{m}\t{s}\t{show(s)}' if tsv else show(s).strip())


if __name__ == '__main__':
    main()
