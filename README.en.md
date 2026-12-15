# amper-dam-z80-1989

**Dam gate control system for the Greek Public Power Corporation (ΔΕΗ / DEH), Aliakmon river near Veria —
Central Computer, Z80 assembly, AMPER S.A., 1988–1989**

▶ **[Try it in your browser](https://velissariouc.github.io/amper-dam-z80-1989/emu/web/?lang=en)**: the original
1989 code runs on an emulated AMPER card rack, with a VT100 terminal (Greek ELOT 927 character set), an event
printer and a simulated Local computer at the dam. The page has an English mode (button **EN/ΕΛ**).

In English mode the terminal runs an **English build of the same 1989 code**: only the program's messages were
translated, each one padded to exactly the original length, so every routine sits at the same address and the EPROM
is byte-for-byte the same size (emu/en_strings.py). The button **Screens** switches to the authentic Greek EPROM;
then a panel translates whatever the screen shows and every printer line is translated underneath.

[Ελληνικά](README.md)

## What is in the repository

| | |
|---|---|
| `*.MAC` | The surviving Z80 source, untouched. It is in Microsoft M80 syntax, written on a Kaypro portable under CP/M, with the last change on 14-3-1989. The files keep their CP/M ^Z padding |
| `TEKMHRIWSH_VERIA.md` / `.pdf` | Full documentation (in Greek). It covers the AMPER hardware, the scheduler, the Central↔Local protocol, the screens, the alarms, the bugs found and the history of the site |
| `emu/` | The emulator. It assembles the original source with zmac/ld80 and adds a Z80 core, models of the CPU and SAFETY cards, a VT100 terminal and the simulated Local. See [`emu/README.md`](emu/README.md) |
| `Φραγμα.png` | The Agia Varvara spillway after the 2004–2008 reconstruction |

## The system in brief

* **Central Computer (this code).**
  * Hardware: a Z80 at 3.6864 MHz in an AMPER rack, with a CPU card (CTC, PIO, SIO) and a SAFETY card (CTC, PIO, SIO and a watchdog).
  * Location: an adjacent DEH power station. It talked to the Local computer at the dam over a 1200 baud serial line through a baseband modem.
  * Communication with the Local: a DLE-framed protocol, with CRC-8 on the header and CRC-16 on the body, and ACK/NAK.
* **What the Central program does.**
  * Supervises the 6 gates and lets the operator command them.
  * Has summer, winter and "special" operating modes.
  * Runs a weekly irrigation programme.
  * Forecasts the reservoir level and the running time of the upstream Asomata hydro plant.
  * Prints every event with day and time.
  * Its software is a small preemptive scheduler driven by a ≈10 ms CTC interrupt.
* **Local Computer.** It was an AMPER Z80 PLC with digital input (HIC), digital output (HOC) and analog input (HAIC) cards. Its code has not survived. In the emulator it is replaced by a reconstruction: the protocol is exact, but the gate control and the hydraulics are illustrative.
* **Authors (from the source comments).**
  * G. Christidis: communications and console.
  * K. Velissariou: operator interface (`MAN.MAC`, 1/9/88).
  * I. Gatopoulos: BCD library.

The old diversion weir and its 6 gates were replaced by a new reregulating dam (5 flap gates) in 2004–2008, so
this system is long retired.

## Licence

The historic 1988–89 code is published for documentation and preservation. No licence to use it is granted.
The tools in `emu/tools` keep their own licences: zmac is public domain, and ld80 is GPL, with its source next to
the binary. Both come from http://48k.ca.
