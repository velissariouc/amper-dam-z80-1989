"""Αγγλικές μεταφράσεις των μηνυμάτων του Κεντρικού, για την αγγλική EPROM του εξομοιωτή.

English translations of the Central's messages, for the English EPROM of the emulator.

Κανόνες / rules (ελέγχονται από το m80conv.py --lang en):
  * κλειδί = το κυριολεκτικό της πηγής ακριβώς (ELOT 927: πεζά λατινικά = ελληνικά κεφαλαία)
  * μετάφραση: ΜΟΝΟ κεφαλαία (τα πεζά a..x το τερματικό τα δείχνει ως ελληνικά), όχι ' ή ;
  * μήκος <= του πρωτοτύπου· συμπληρώνεται με κενά (ή τελείες αν το πρωτότυπο τελειώνει σε τελείες),
    ώστε η διάταξη της EPROM να μένει ίδια byte προς byte
  * όπου το πρωτότυπο τελειώνει σε '#', η μετάφραση τελειώνει κι αυτή σε '#' (στοιχισμένη δεξιά)
"""


def _cols(width, *items):
    """Λέξεις σε συγκεκριμένες στήλες: _cols(69, (0, 'MONDAY'), (11, 'TUESDAY'), ...)."""
    s = [' '] * width
    for col, word in items:
        s[col:col + len(word)] = list(word)
    return ''.join(s).rstrip()


def _right(word, width=10):
    """Δεξιά στοίχιση με '#' στο τέλος (ονόματα ημερών, MOVES DAYs)."""
    return word.rjust(width - 1) + '#'


T = {
    # ---- RAM / MAN: τρόπος λειτουργίας. Το 1ο γράμμα κρίνει τον τρόπο (βλ. CODE_PATCHES)
    'EIdIKO    pPOcPAMMA': 'FIXED FLOW MODE',
    'hEPINO    pPOcPAMMA': 'SUMMER MODE',
    'XEIMEPINO pPOcPAMMA': 'WINTER MODE',
    'EIdIKO pPOcPAMMA': 'FIXED FLOW MODE',
    'hEPINO pPOcPAMMA': 'SUMMER MODE',
    # ---- USE: εκκίνηση
    'pEPIMENETE...': 'PLEASE WAIT..',
    'EKKINHrH KENTPIKOY YpOkOcIrTH': 'CENTRAL COMPUTER START-UP',
    '1. MEPIKH EpANEKKINHrH': '1. PARTIAL RESTART',
    '2. OkIKH EpANEKKINHrH': '2. TOTAL RESTART',
    'hYMHhEITE NA KATAXxPHrETE: HMEPA,xPA,kEpTA...': 'REMEMBER TO ENTER: DAY, HOUR, MINUTES...',
    'KAI pPOcPAMMA kEITOYPcIAr': 'AND THE OPERATING MODE',
    'EpIkEnTE 1 H 2:': 'CHOOSE 1 OR 2:',
    'EpIkEnTE 1:': 'CHOOSE 1:',
    # ---- CRX: εκτυπωτής συμβάντων
    'EpIhYMHTH pAPOXH=': 'DESIRED FLOW=',
    'ETEhH rE AYTOMATO EkEcXO TO hYPO/MA NO: ': 'AUTOMATIC CONTROL SET FOR GATE NO: ',
    'ETEhH rE XEIPOKINHTO EkEcXO TO hYPO/MA NO: ': 'MANUAL CONTROL SET FOR GATE NO: ',
    'ruAkMA MNHMHr NON-VOLATILE TOpIKOY': 'LOCAL NON-VOLATILE MEMORY ERROR',
    'ApOYrIA +24VOLTS - BPAX/MA,AruAkEIA...': 'NO +24VOLTS - SHORT CIRCUIT,FUSE...',
    'ArYNEpEIA hErHr - hEPMIKOr,BOHh.PEkE...': 'POSITION MISMATCH - THERMAL,AUX.RELAY..',
    'ruAkMA EpAcxciKOY ANIXNEYTH': 'INDUCTIVE SENSOR ERROR',
    'MH ENEPcOpOIHrH PEkE IrXIOr': 'POWER RELAY NOT ENERGISED',
    'pIhANO BPAX/MA rE PEkE IrXYOr': 'POSSIBLE SHORT IN POWER RELAY',
    'ANOIcMA hYPAr MEcAkYTEPO ApO 2 METPA': 'GATE OPENING GREATER THAN 2 METRES',
    'ENdEInH YpEPXEILIrHr ApO ukOTEPOdIAKOpTH,EpIrKEYhEITE TO hYPO/MA':
        'OVERFLOW SIGNALLED BY FLOAT SWITCH, VISIT THE DAM',
    'O KINdYNOr YpEPXEIkIrHr pAPEIkhE pPOrxPINA': 'DANGER OF OVERFLOW HAS PASSED FOR NOW',
    'BkABH rTAhMHMETPOY KATANTHr - AruAkEIA,pIEZOrTATHr...': 'DOWNSTREAM GAUGE FAULT - FUSE,PRESSURE SENSOR...',
    'ApOKATArTArH BkABHr rTAhMHMETPOY KATANTHr': 'DOWNSTREAM GAUGE RESTORED',
    'BkABH rTAhMHMETPOY ANANTHr - AruAkEIA,pIEZOrTATHr...': 'UPSTREAM GAUGE FAULT - FUSE,PRESSURE SENSOR...',
    'ApOKATArTArH BkABHr ANANTHr': 'UPSTREAM GAUGE RESTORED',
    'BkABH rTAhMHMETPxN: ANANTH<KATANTH': 'GAUGE FAULT: UPSTREAM<DOWNSTREAM',
    'ApOKATArTArH BkABHr rTAhMHMETPxN: ANANTH>KATANTH': 'GAUGES RESTORED: UPSTREAM>DOWNSTREAM',
    'BkABH rTHN KAPTA METATPOpHr A/D: HAIC': 'FAULT IN A/D CONVERTER CARD: HAIC',
    'ApOKATArTArH BkABHr rTHN KAPTA A/D': 'A/D CARD FAULT RESTORED',
    'pPOrOXH: AMErOr KINdYNOr YpEpXEIkIrHr,EkENnATE rTAhMH': 'WARNING: IMMEDIATE DANGER OF OVERFLOW,CHECK LEVEL',
    ' pPOrOXH: O KINdYNOr YpEPXEIkIrHr pAPEIkhE pPOrxPINA': ' WARNING: DANGER OF OVERFLOW HAS PASSED FOR NOW',
    'ApOKATArTHrATE TON AYTOMATO EkEcXO MOkir OMAkOpOIHhEI H rTAhMH':
        'RESTORE AUTOMATIC CONTROL AS SOON AS THE LEVEL IS NORMAL',
    'pPOrOXH: ApOkEIA ukOTEPOdIAKOpTH YpEPXEIkIrHr': 'WARNING: OVERFLOW FLOAT SWITCH LOST',
    'EpANArYNdErH ukOTEPOdIAKOpTH YpEPXEIkIrHr': 'OVERFLOW FLOAT SWITCH RECONNECTED',
    'H EpIhHMHTH pAPOXH dEN MpOPEI NA EpITEYXhEI: XAMHkH rTAhMH':
        'THE DESIRED FLOW CANNOT BE REACHED: LOW LEVEL',
    'EpANEKKINHrH TOpIKOY YpOkOcIrTH': 'LOCAL COMPUTER RESTARTED',
    'ANIXNEYhEI BkABH rTO hYPO/MA NO: ': 'FAULT DETECTED ON GATE NO: ',
    'EdOhEI ENTOkH cENIKHr KATABIBArHr': 'GENERAL LOWERING COMMAND ISSUED',
    'RESET HkEKTPONOMOY cENIKHr KATABIBArHr': 'GENERAL LOWERING RELAY RESET',
    'pPOrOXH: TAkANTxrH hYPOuPAcMATOr': 'WARNING: GATE OSCILLATION',
    'KARx TEPMATIrMOr hYPOuPAcMATOr NO 4': 'UPPER LIMIT SWITCH OF GATE NO 4',     # «ΚΑΡΩ»: τυπογραφικό του 1989
    'ApOKATArTArH EpIKOINxNIAr': 'COMMUNICATION RESTORED',
    'dIAKOpH EpIKOINxNIAr': 'COMMUNICATION LOST',
    # ---- MAN: μενού και Εποπτεία
    ' AMpEP A.E.        rYrTHMATA HkEKTPONIKxN YpOkOcIrTxN                          ':
        ' AMPER S.A.        COMPUTER SYSTEMS',
    'KATAkOcOr EpIkOcxN': 'MAIN MENU',
    '1. EpOpTEIA hYqOuqAcMATxN': '1. GATE SUPERVISION',
    '2. KATAXxqHrH pAqAMETqxN kEITOYqcIAr': '2. OPERATING PARAMETERS',
    '3. KATAXxqHrH pqOcqAMMATOr AqdEYrHr': '3. IRRIGATION PROGRAMME',
    '4. pqOBkEwH EkAXIrTOY XqONOY kEITOYqcIAr YHr': '4. FORECAST OF MINIMUM HYDRO PLANT RUN',
    '5. KATAXxPHrH pINAKA IrXYOr / pAPOXHr': '5. POWER / FLOW TABLE',
    '6. KATAXxPHrH pINAKA rTAhMHr / pAPOXHr': '6. LEVEL / FLOW TABLE',
    'EpIkOcH': 'CHOICE',
    'EpOpTEIA hYPOuPAcMATxN': 'GATE SUPERVISION',
    'ANOIcMA': 'OPENING',
    'hYP/TxN:': 'GATES M:',
    'ANANTH   :       METPA': 'UPSTREAM :       M',
    'KATANTH  :        >>': 'DOWNSTR. :        >>',
    'pAPOXH': 'FLOW',
    'pPAcMATIKH :    M3/SEC': 'ACTUAL     :    M3/SEC',
    'EpIhYMHTH  :    M3/SEC': 'DESIRED    :    M3/SEC',
    'KkEIdxMENO pkHKTPOkOcIO': 'KEYBOARD LOCKED',
    'K: hEPINO pPOcPAMMA': 'K: SUMMER MODE',
    'X: XEIMEPINO pPOcPAMMA': 'X: WINTER MODE',
    'E: EpIhYMHTH pAPOXH': 'E: DESIRED FLOW',
    'A: ANAcNxPIrH ruAkMATOr': 'A: ACKNOWLEDGE FAULT',
    'ESC : KATAkOcOr EpIkOcxN': 'ESC : MAIN MENU',
    'EpIkOcH: ': 'CHOICE: ',
    'ANAcNxPIrH MHNYMATxN ApO TON XEIPIrTH': 'MESSAGES ACKNOWLEDGED BY THE OPERATOR',
    'KATAXxPHrH pPOcPAMMATOr APdEYrHr': 'IRRIGATION PROGRAMME',
    'dEYTEPA    TPITH    TETAPTH    pEMpTH   pAPArKEYH   rABBATO   KYPIAKH':
        _cols(69, (0, 'MONDAY'), (11, 'TUESDAY'), (20, 'WEDNESDAY'), (31, 'THURSDAY'), (40, 'FRIDAY'),
              (52, 'SATURDAY'), (62, 'SUNDAY')),
    'EBdOMAdIAIOr OcKOr NEPOY : ': 'WEEKLY WATER VOLUME : ',
    'MErOr HMEPHrIOr OcKOr : ': 'MEAN DAILY VOLUME : ',
    'I-IdIA TIMH': 'I-SAME',
    'NEA TIMH ': 'NEW VALUE',
    'NEA TIMH': 'NEW VAL.',
    # ---- PARAME: παράμετροι (οι τελείες συμπληρώνονται αυτόματα)
    'KATAXxPHrH pAPAMETPxN kEITOYPcIAr': 'OPERATING PARAMETERS',
    'rTAhEPA K X 16 ............................': 'CONSTANT K X 16 ',
    'ANOXH pAPOXHr pPAcMATIKHr-EpIhYMHTHr,M3/SEC': 'TOLERANCE ACTUAL-DESIRED FLOW, M3/SEC',
    'MEcIrTH EpIhYMHTH pAPOXH (M3/SEC)..........': 'MAXIMUM DESIRED FLOW (M3/SEC)',
    'rTAhMH YpEPXEIkHrHr KATANTHr (CM) .........': 'DOWNSTREAM OVERFLOW LEVEL (CM) ',
    'dIAuOPA rTAhMHr pYhMENxN (CM)..............': 'RIVER-BED LEVEL DIFFERENCE (CM)',
    'ANOXH PYhMIrHr ANOIcMATOr hYPO/TxN (CM)....': 'GATE OPENING TOLERANCE (CM)',
    'pkHhOr dEIcMATxN MErOY OPOY................': 'SAMPLES FOR AVERAGING',
    'rYXNOTHTA EKTEkErHr KATANOMHr pAPOXHr (MIN)': 'FLOW DISTRIBUTION INTERVAL (MIN)',
    'HMEPA (dEYTEPA -> 1 ... KYPIAKH -> 7)......': 'DAY (MONDAY -> 1 ... SUNDAY -> 7)',
    'xPA .......................................': 'TIME ',
    'MEcIrTH dIAuOPA hErHr METAnY hYPO/TxN (CM).': 'MAX POSITION DIFFERENCE OF GATES (CM)',
    'XPONOr pPOBkEwHr ANEpAPKOYr rTAhMHr...(MIN)': 'LOW LEVEL FORECAST HORIZON (MIN)',
    'OcKOr (M3) / rTAhMH (CM)...................': 'VOLUME (M3) / LEVEL (CM)',
    '  rABBATO#': _right('SATURDAY'),
    '  dEYTEPA#': _right('MONDAY'),
    '    TPITH#': _right('TUESDAY'),
    '  TETAPTH#': _right('WEDNESDAY'),
    '   pEMpTH#': _right('THURSDAY'),
    'pAPArKEYH#': _right('FRIDAY'),
    '  KYPIAKH#': _right('SUNDAY'),
    ' KATAXxPHrH pINAKA IrXYOr / pAPOXHr': ' HYDRO PLANT POWER / FLOW TABLE',
    'IrXYr (MW) pAPOXH (M3/SEC) IrXYr (MW) pAPOXH (M3/SEC) IrXYr (MW) pAPOXH(M3/SEC)':
        'POWER (MW) FLOW   (M3/SEC) POWER (MW) FLOW   (M3/SEC) POWER (MW) FLOW  (M3/SEC)',
    '      rTAhMH<82 M             82 M<rTAhMH<84 M            84<rTAhMH':
        '      LEVEL <82 M             82 M<LEVEL <84 M            84<LEVEL',
    # ---- M6
    ' KATAXxPHrH pINAKA pAPOXHr (M3/SEC) - rTAhMHr pANx ApO TON ANABAhMO (M)':
        ' FLOW (M3/SEC) / LEVEL ABOVE THE SILL (M) TABLE',
    # ---- P: πρόβλεψη
    'E-EpANAkHwH    P-pkHPxrH kIMNHr   RETURN-EpOMENO BHMA   ESC-pINAKAr EpIkOcxN':
        'E-REPEAT    P-FILL RESERVOIR   RETURN-NEXT STEP   ESC-MAIN MENU',
    'E-EpANAkHwH    RETURN-EpOMENO BHMA   ESC-pINAKAr EpIkOcxN': 'E-REPEAT    RETURN-NEXT STEP   ESC-MAIN MENU',
    'xuEkIMOr OcKOr = ': 'USEFUL VOLUME = ',
    'rTAhMH pEPATOr YHr = ': 'LEVEL AT HPP END = ',
    'KATAXxPHrTE IrXY  pPxTHr  MONAdAr : ': 'ENTER POWER OF UNIT 1 (MW)       : ',
    'KATAXxPHrTE IrXY dEYTEPHr MONAdAr : ': 'ENTER POWER OF UNIT 2 (MW)       : ',
    'pPOTEINOMENH MEcIrTH IrXYr : ': 'SUGGESTED MAXIMUM POWER : ',
    'KATAXxPHrTE XPONO kHnHr EpOMENHr kEITOYPcIAr YHr ': 'ENTER END TIME OF THE NEXT HYDRO PLANT RUN ',
    'rYMMETOXH dYO MONAdxN ; (N/O) ': 'BOTH UNITS RUNNING? N=YES O=NO',     # τα πλήκτρα μένουν N (ΝΑΙ) / O (ΟΧΙ)
    '   OXI': '    NO',
    '   NAI': '   YES',
    'KATAXxPHrTE rTAhMH  ArxMATxN (CM) : ': 'ENTER ASOMATA RESERVOIR LEVEL (CM): ',
    'pPOcPAMMA APdEYrHr Exr THN ENAPnH : ': 'IRRIGATION PROGRAMME TO THE START: ',
    'EuIKTO': 'OK',
    'ANEuIKTO': 'NOT OK',
    'ApAITOYMENH pAPOXH ApO pPOcPAMMA APdEYrHr = ': 'FLOW REQUIRED BY IRRIGATION PROGRAMME = ',
    'ANTIrTOIXOYrA MEcIrTH pAPOXH = ': 'CORRESPONDING MAXIMUM FLOW = ',
    ' AYPIO': ' TMRW.',
    'rTAhMH ENAPnHr YHr = ': 'LEVEL AT HPP START = ',
    'pqOBkEwH hEPINHr kEITOYPcIAr YHr': 'SUMMER HYDRO PLANT RUN FORECAST',
    'pAPOYrA rTAhMH = ': 'PRESENT LEVEL = ',
    'KATAXxPHrTE XPONO ENAPnHr EpOMENHr kEITOYPcIAr YHr ': 'ENTER START TIME OF THE NEXT HYDRO PLANT RUN ',
    'pPOcPAMMA APdEYrHr dYNATO Exr ': 'IRRIGATION POSSIBLE UNTIL ',
    'dIAPKEIA kEITOYPcIAr (kEpTA) = ': 'RUNNING TIME (MINUTES) = ',
    'H kIMNH EINAI cEMATH': 'RESERVOIR IS FULL',
    # ---- REFRES: γραμμή διαγνωστικών (σύντομα)
    'APdEYrH Exr ': 'IRRIG. TILL ',
    '+24VOLT,': '+24VOLT,',
    'ArYNEpEIA hErHr,': 'POS.MISMATCH,',
    'EpAcxcIKOr ANIXNEYTHr,': 'INDUCTIVE SENSOR,',
    'AYTOrH/rH,': 'SELF-HOLD,',
    'BPAX.AYTOr/rH,': 'SHORT S-HOLD,',
    'ANOIcMA>2METPA,': 'OPENING>2M,',
    'YpEPXEIkIrH,': 'OVERFLOW,',
    'KATANTH=0,': 'DOWNSTR=0,',
    'ANANTH=0,': 'UPSTR=0,',
    'ANANTH<KATANTH,': 'UPSTR<DOWNSTR,',
    'KATANTH>OPIO,': 'DOWNSTR>LIM,',
    'ApOYrIA ukOT,': 'NO FLOAT SW,',
    'ANEpITEYKTH EpIhYMHTH TIMH,': 'DESIRED FLOW UNREACHABLE,',
    'EKKIN.TOpIKOY,': 'LOCAL RESTART,',
    'TAkANTxrH,': 'OSCILLAT.,',
    'pPOBkEpETAI ANEpAPKEIA APdEY,': 'IRRIGATION SHORTAGE FORECAST,',
    'dIAKOpH EpIKOIN,': 'COMM. LOST,',
}
# Τερματικοί διακόπτες (6 θύρες)
for _n in range(1, 7):
    T[f'KATx TEPMATIrMOr hYPOuPAcMATOr NO {_n}'] = f'LOWER LIMIT SWITCH OF GATE NO {_n}'
    T[f'ANx TEPMATIrMOr hYPOuPAcMATOr NO {_n}'] = f'UPPER LIMIT SWITCH OF GATE NO {_n}'
    T[f'KATx{_n},'] = f'LOW{_n},'
    T[f'ANx{_n},'] = f'UP{_n},'

# Αλλαγές κώδικα που συνοδεύουν τις μεταφράσεις: το 1ο γράμμα του MODEs κρίνει τον τρόπο λειτουργίας.
# 'h' (Θερινό) -> 'S' (SUMMER), 'X' (Χειμερινό) -> 'W' (WINTER). Το ειδικό («FIXED») δεν ελέγχεται.
CODE_PATCHES = [
    ('P.MAC', "CASE\t'X',XEIMER", "CASE\t'W',XEIMER"),
    ('P.MAC', "CASE\t'h',THERIN", "CASE\t'S',THERIN"),
    ('P.MAC', "CHKSTA:\tLD\tA,(MODEs)    \r\n\tCP\t'h'", "CHKSTA:\tLD\tA,(MODEs)    \r\n\tCP\t'S'"),
    ('REFRES.MAC', "LD\tA,(MODEs)\r\n\tCP\t'h'", "LD\tA,(MODEs)\r\n\tCP\t'S'"),
]
