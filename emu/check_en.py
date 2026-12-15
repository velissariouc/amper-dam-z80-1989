"""Ελέγχει όλες τις αγγλικές μεταφράσεις (en_strings.py) μαζί: μήκος, πεζά, '#'."""
import re
import sys

import en_strings as e

sys.stdout.reconfigure(encoding='utf-8')
bad = 0
for k, v in e.T.items():
    why = []
    if len(v) > len(k):
        why.append(f'{len(v)}>{len(k)}')
    if re.search(r"[a-z';]", v):
        why.append('πεζά/\'/;')
    if k.endswith('#') and (len(v) != len(k) or not v.endswith('#')):
        why.append('#')
    if why:
        bad += 1
        print(why, repr(k), '->', repr(v))
print('εντάξει' if not bad else f'{bad} προβλήματα')
