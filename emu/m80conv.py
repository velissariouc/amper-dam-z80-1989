"""Μετατρέπει τις πηγές M80 (CP/M, Kaypro) του φακέλου VERIA ώστε να τις δέχεται ο zmac.

Τα πρωτότυπα .MAC ΔΕΝ αλλάζουν· τα μετατρεπόμενα γράφονται στο emu\\build.

Αλλαγές (μόνο συντακτικές, ο παραγόμενος κώδικας μένει ίδιος):
  * αποκοπή στο ^Z (τέλος αρχείου CP/M)
  * INCLUDE B:X        -> INCLUDE X        (δισκέτα B: του Kaypro)
  * EXTERNAL           -> EXTRN
  * IFB <x> / IFNB <x> -> IF NUL x / IF !NUL x
  * IFE expr           -> IF (expr) == 0
  * οδηγίες στην 1η στήλη (GLOBAL, EXT ...) -> με εσοχή
  * το αχρησιμοποίητο σύμβολο NC (=00H, εντολή SIO) -> NC_CMD (συγκρούεται με τη συνθήκη NC)
"""
import pathlib
import re
import sys

SRC = pathlib.Path(__file__).resolve().parent.parent
LANG = sys.argv[sys.argv.index('--lang') + 1] if '--lang' in sys.argv else 'el'
DST = pathlib.Path(__file__).resolve().parent / ('build' if LANG == 'el' else f'build-{LANG}')

# ------------------------------------------------------------------ αγγλική EPROM (--lang en)
# Αλλάζουν ΜΟΝΟ τα κείμενα (με ίδιο μήκος) και οι λίγες συγκρίσεις που εξαρτώνται από αυτά (en_strings.py).


def literals(line: str):
    """(αρχή, τέλος) των '...' μιας γραμμής πριν από το σχόλιο· το ';' μέσα σε εισαγωγικά δεν είναι σχόλιο."""
    out, i = [], 0
    while i < len(line):
        c = line[i]
        if c == ';':
            break
        if c == "'":
            j = line.find("'", i + 1)
            if j < 0:
                break
            out.append((i + 1, j))
            i = j + 1
            continue
        i += 1
    return out


def fit(orig: str, tr: str) -> str:
    """Η μετάφραση στο ίδιο ακριβώς μήκος με το πρωτότυπο."""
    if re.search(r"[a-z';]", tr):
        raise SystemExit(f'Μη επιτρεπτοί χαρακτήρες (πεζά, \' ή ;) στη μετάφραση: {tr!r}')
    if len(tr) > len(orig):
        raise SystemExit(f'Μεγαλύτερη από το πρωτότυπο ({len(tr)} > {len(orig)}): {tr!r}  <-  {orig!r}')
    if orig.endswith('#'):
        if not tr.endswith('#') or len(tr) != len(orig):
            raise SystemExit(f'Πρέπει να τελειώνει σε # με ίδιο μήκος: {tr!r}')
        return tr
    pad = '.' if orig.rstrip().endswith('..') else ' '
    if pad == ' ' and re.search(r'[:=]\s*$', orig):      # ακολουθεί τιμή: στοίχιση δεξιά, κολλητά στην τιμή
        return ' ' * (len(orig) - len(tr)) + tr
    return tr + pad * (len(orig) - len(tr))


def translate_line(line: str, table: dict, used: set, missing: set) -> str:
    for a, b in reversed(literals(line)):
        s = line[a:b]
        if s in table:
            line = line[:a] + fit(s, table[s]) + line[b:]
            used.add(s)
        elif re.search(r'[a-x]', s) and len(re.sub(r'[^A-Za-z]', '', s)) >= 3:
            missing.add(s)
    return line

DIRECTIVES = {'GLOBAL', 'PUBLIC', 'ENTRY', 'EXT', 'EXTRN', 'EXTERNAL', 'INCLUDE', 'CSEG', 'DSEG',
              'ASEG', 'END', 'ORG', 'IF', 'IFE', 'IFB', 'IFNB', 'IFDEF', 'IFNDEF', 'ELSE', 'ENDIF',
              '.Z80', 'TITLE', 'PAGE', 'NAME', 'DEFB', 'DEFW', 'DEFS', 'DEFM', 'DB', 'DW', 'DS'}


def convert_line(ln: str) -> str:
    code, sep, comment = ln.partition(';')
    stripped = code.strip()
    if not stripped:
        return ln
    first = re.split(r'\s+', stripped, maxsplit=1)[0].upper()
    if code[:1] not in (' ', '\t') and first in DIRECTIVES:
        code = '\t' + code
    code = re.sub(r'(?i)^(\s*INCLUDE\s+)[A-P]:', r'\1', code)
    code = re.sub(r'(?i)^(\s*)EXTERNAL\b', r'\1EXTRN', code)
    code = re.sub(r'(?i)^(\s*)IFB\s*<([^>]*)>', r'\1IF NUL \2', code)
    code = re.sub(r'(?i)^(\s*)IFNB\s*<([^>]*)>', r'\1IF !NUL \2', code)
    code = re.sub(r'(?i)^(\s*)IFE\s+(.+?)\s*$', r'\1IF (\2) == 0', code)
    code = re.sub(r'(?i)^NC(\s+EQU\b)', r'NC_CMD\1', code)
    # Το RFRFLG (= 0, RAM.MAC) είναι δηλωμένο EXT αλλά χρησιμοποιείται ως αριθμός bit σε BIT/SET/RES:
    # δεν γίνεται relocation μέσα στον κωδικό εντολής, οπότε βάζουμε την τιμή του.
    code = re.sub(r'(?i)\b(BIT|SET|RES)(\s+)RFRFLG\b', r'\1\g<2>0', code)
    # ΔΙΟΡΘΩΣΗ ΣΦΑΛΜΑΤΟΣ του πρωτοτύπου: στη γραμμή BLABH του CRX.MAC λείπει η μακροεντολή PRINT.
    code = re.sub(r"^(BLABH:\s*)('ANIXNEYhEI)", r'\1PRINT\t\2', code)
    # ΑΛΛΑΓΗ ΓΙΑ ΤΟΝ ΕΞΟΜΟΙΩΤΗ (όχι διόρθωση σφάλματος): το USE.MAC γράφει «ΕΠΙΛΕΞΤΕ 1:», ενώ το
    # RD_KEY δέχεται 1 ή 2. Για να μη μπερδεύεται ο επισκέπτης γράφουμε «ΕΠΙΛΕΞΤΕ 1 Η 2:».
    code = code.replace("WRITE\t'EpIkEnTE 1:'", "WRITE\t'EpIkEnTE 1 H 2:'")
    code = code.replace("WRITE 'EpIkEnTE 1:'", "WRITE 'EpIkEnTE 1 H 2:'")
    return code + sep + comment


NUM = re.compile(r"(?i)^(?:([0-9][0-9A-F]*)H|([01]+)B|([0-9]+)D?|'(.)')$")
EQU_RE = re.compile(r'(?i)^([A-Z_?@.$][\w?@.$]*):?\s+EQU\s+([^;]+)')
LIST_RE = re.compile(r'(?i)^\s*(GLOBAL|PUBLIC|ENTRY|EXT|EXTRN|EXTERNAL)\s+([^;]+)')


def eval_expr(expr: str, known: dict):
    """Απλός υπολογισμός σταθερών EQU (αριθμοί, γνωστά ονόματα, + - * /)."""
    toks = re.findall(r"'.'|[\w?@.$]+|[-+*/()]", expr.strip())
    py = []
    for t in toks:
        if t in '+-*/()':
            py.append('//' if t == '/' else t)
            continue
        m = NUM.match(t)
        if m:
            h, b, d, c = m.groups()
            py.append(str(int(h, 16) if h else int(b, 2) if b else int(d) if d else ord(c)))
        elif t.upper() in known:
            py.append(str(known[t.upper()]))
        else:
            return None
    try:
        # Ασφαλές: η συμβολοσειρά αποτελείται μόνο από ακέραιους και + - * // ( ), όπως ελέγχθηκε παραπάνω.
        return eval(''.join(py), {'__builtins__': {}}) & 0xFFFF
    except Exception:
        return None


def absolute_exports(texts: dict) -> dict:
    """Σταθερές (EQU) που εξάγονται με GLOBAL/PUBLIC και εισάγονται αλλού με EXT."""
    consts, exported, imported = {}, set(), set()
    for _ in range(3):                       # μερικά περάσματα για EQU που εξαρτώνται από άλλα
        for text in texts.values():
            for ln in text.split('\n'):
                m = EQU_RE.match(ln.split(';')[0].strip())
                if m and m.group(1).upper() not in consts:
                    v = eval_expr(m.group(2), consts)
                    if v is not None:
                        consts[m.group(1).upper()] = v
    for text in texts.values():
        for ln in text.split('\n'):
            m = LIST_RE.match(ln)
            if m:
                names = {n.strip().upper() for n in m.group(2).split(',') if n.strip()}
                (exported if m.group(1).upper() in ('GLOBAL', 'PUBLIC', 'ENTRY') else imported).update(names)
    return {n: consts[n] for n in exported & imported if n in consts}


def strip_ext(line: str, absnames: dict) -> str:
    m = LIST_RE.match(line)
    if not m or m.group(1).upper() not in ('EXT', 'EXTRN', 'EXTERNAL'):
        return line
    keep = []                     # χωρίς τις σταθερές και χωρίς διπλοεγγραφές (π.χ. ASCII δύο φορές στο SCREEN.MAC)
    for n in (x.strip() for x in m.group(2).split(',')):
        if n and n.upper() not in absnames and n.upper() not in (k.upper() for k in keep):
            keep.append(n)
    rest = line[m.end():]
    return (line[:m.start(2)] + ','.join(keep) + rest) if keep else ';' + line


def main() -> None:
    DST.mkdir(exist_ok=True)
    files = list(SRC.glob('*.MAC')) + list(SRC.glob('*.ASM'))
    texts = {f: f.read_bytes().split(b'\x1a', 1)[0].decode('cp437').replace('\r\n', '\n') for f in files}
    absnames = absolute_exports(texts)
    table, patches, used, missing, patched = {}, [], set(), set(), 0
    if LANG == 'en':
        sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
        import en_strings
        table, patches = en_strings.T, en_strings.CODE_PATCHES
    for f, text in texts.items():
        lines = [strip_ext(convert_line(l), absnames) for l in text.split('\n')]
        if table and f.name.upper() not in ('DAMSYS.MAC', 'SYSINI.MAC', 'SYSRAM.MAC', 'SYSLEV.MAC',
                                            'USEINI.MAC', 'CRXCHR.MAC', 'CTXCHR.MAC', 'BINBCD.MAC'):
            lines = [translate_line(l, table, used, missing) for l in lines]
            joined = '\r\n'.join(lines)
            for fname, old, new in patches:
                if fname.upper() == f.name.upper():
                    if joined.count(old) != 1:
                        raise SystemExit(f'Η αλλαγή κώδικα δεν βρέθηκε ακριβώς μία φορά στο {fname}: {old!r}')
                    joined = joined.replace(old, new); patched += 1
            lines = joined.split('\r\n')
        if f.name.upper() != 'EQUS.MAC' and f.suffix.upper() == '.MAC' and f.name.upper() != 'M-SCRN.MAC':
            # Οι εξαγόμενες σταθερές ορίζονται τοπικά στο τέλος, αν το module δεν τις ορίζει ήδη.
            end = next((i for i in range(len(lines) - 1, -1, -1)
                        if re.match(r'(?i)^\s*END\b', lines[i].split(';')[0])), len(lines))
            extra = ['; --- constants of other modules (instead of EXT, see m80conv.py) ---']
            for n, v in sorted(absnames.items()):
                extra += [f'\tIFNDEF {n}', f'{n}\tEQU\t0{v:04X}H', '\tENDIF']
            lines[end:end] = extra
        (DST / f.name).write_bytes('\r\n'.join(lines).encode('cp437'))
    print(f'{len(files)} αρχεία -> {DST}; σταθερές αντί για EXT: ' +
          ', '.join(f'{n}={v:X}h' for n, v in sorted(absnames.items())))
    if table:
        print(f'αγγλικά: {len(used)} κείμενα μεταφράστηκαν, {patched}/{len(patches)} αλλαγές κώδικα')
        unused = set(table) - used
        if unused:
            print('ΠΡΟΣΟΧΗ, αχρησιμοποίητες μεταφράσεις:', sorted(unused))
        if missing:
            print('ΠΡΟΣΟΧΗ, χωρίς μετάφραση:', sorted(missing))


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    main()
