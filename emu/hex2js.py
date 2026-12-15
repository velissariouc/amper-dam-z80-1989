"""Intel HEX (ld80) -> rom.js για τον εξομοιωτή στον browser.

Γράφει: emu/web/rom.js  με  window.VERIA_ROM = {base64 εικόνας 0000-..., symbols{...}}
"""
import base64
import json
import pathlib
import sys

HERE = pathlib.Path(__file__).resolve().parent
BUILD = HERE / 'build'


def read_hex(path: pathlib.Path):
    mem, lo, hi = {}, 0xFFFF, 0
    for ln in path.read_text().splitlines():
        if not ln.startswith(':'):
            continue
        b = bytes.fromhex(ln[1:])
        n, addr, typ = b[0], (b[1] << 8) | b[2], b[3]
        if typ == 0:
            for i in range(n):
                mem[addr + i] = b[4 + i]
            lo, hi = min(lo, addr), max(hi, addr + n - 1)
    return mem, lo, hi


def read_sym(path: pathlib.Path) -> dict:
    """Πίνακας «Symbol Value Module File» του ld80 -m."""
    syms, in_table = {}, False
    for ln in path.read_text().splitlines():
        if ln.startswith('Symbol'):
            in_table = True
            continue
        parts = ln.split()
        if in_table and len(parts) >= 2 and not ln.startswith('='):
            try:
                syms[parts[0]] = int(parts[1], 16)
            except ValueError:
                pass
    return syms


def main() -> None:
    sys.stdout.reconfigure(encoding='utf-8')
    lang = sys.argv[1] if len(sys.argv) > 1 else 'el'      # python hex2js.py [en]
    build = BUILD if lang == 'el' else HERE / f'build-{lang}'
    mem, lo, hi = read_hex(build / 'veria.hex')
    ranges = sorted(mem)
    regions, start = [], ranges[0]
    for a, b in zip(ranges, ranges[1:] + [None]):
        if b != a + 1:
            regions.append((start, a))
            start = b
    print('Περιοχές με δεδομένα:', ', '.join(f'{s:04X}-{e:04X}' for s, e in regions))
    rom_end = max(a for a in mem if a < 0x8000) + 1
    rom = bytes(mem.get(a, 0xFF) for a in range(rom_end))
    syms = read_sym(build / 'veria.sym')
    out = HERE / 'web' / ('rom.js' if lang == 'el' else f'rom-{lang}.js')
    out.parent.mkdir(exist_ok=True)
    out.write_text('// Παράγεται από hex2js.py — μην το αλλάζετε με το χέρι\n'
                   f'window.VERIA_ROM{"" if lang == "el" else "_" + lang.upper()} = {{ base64: "{base64.b64encode(rom).decode()}",\n'
                   f'  symbols: {json.dumps(syms, sort_keys=True)} }};\n', encoding='utf-8')
    print(f'ROM 0000-{rom_end - 1:04X} ({rom_end} bytes), {len(syms)} σύμβολα -> {out}')


if __name__ == '__main__':
    main()
