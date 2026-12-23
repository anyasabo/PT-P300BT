"""Compare the Python protocol bytes with the fixture that web/tests also reads.

Run `UPDATE_GOLDEN=1 pytest tests/test_protocol_golden.py` after a real protocol change.
"""

import json
import os
from pathlib import Path

from conftest import FIXTURES, label_args

import labelmaker
import labelmaker_encode
import printlabel
import ptcbp

GOLDEN = Path(__file__).parent / "fixtures" / "protocol.json"


class Sink:
    def __init__(self):
        self.parts = []

    def write(self, data):
        self.parts.append(bytes(data))


def configure(*args, **kwargs):
    sink = Sink()
    labelmaker.configure_printer(sink, *args, **kwargs)
    return b"".join(sink.parts).hex()


READY = b"\x80\x20B0" + bytes([114, 0x30, 0, 0, 0, 0, 12, 1]) + bytes(20)
COMPLETED = READY[:18] + b"\x01" + READY[19:]


class FakePrinter(Sink):
    """Answer the status query, and tell that the print is complete."""

    timeout = 1

    def read(self, _size):
        return READY if self.parts[-1] == ptcbp.serialize_control("get_status") else COMPLETED


def print_job(*, no_print):
    """All bytes of a job that prints tests/fixtures/strip.png and no text."""
    args = label_args("", "--merge", str(FIXTURES / "strip.png"))
    args.lines = False
    args.no_print = no_print
    padded = printlabel.rasterize_label(printlabel.build_label(args), args)
    printer = FakePrinter()
    labelmaker.do_print_job(printer, args, padded.tobytes())
    return b"".join(printer.parts).hex()


def raster(data, nocomp=False):
    return [line.hex() for line in labelmaker_encode.encode_raster_transfer(data, nocomp)]


def snapshot():
    line = bytes(range(16))
    return {
        "control": {
            "reset": ptcbp.serialize_control("reset").hex(),
            "get_status": ptcbp.serialize_control("get_status").hex(),
            "print": ptcbp.serialize_control("print").hex(),
            "zerofill": ptcbp.serialize_control("zerofill").hex(),
            "set_page_margin": ptcbp.serialize_control("set_page_margin", 300).hex(),
        },
        "data": {
            "none": ptcbp.serialize_data(b"\x01\x02\x03", "none").hex(),
            "rle": ptcbp.serialize_data(b"\x00" * 5, "rle").hex(),
        },
        "raster": {
            "input": (bytes(16) + line).hex(),
            "compressed": raster(bytes(16) + line),
            "uncompressed": raster(bytes(16) + line, nocomp=True),
        },
        "print_job": {
            "status_ready": READY.hex(),
            "status_completed": COMPLETED.hex(),
            "print": print_job(no_print=False),
            "no_print": print_job(no_print=True),
        },
        "configure": {
            "default": configure(16, (1, 12, 0)),
            "auto_cut_chain_margin": configure(
                640, (1, 12, 0), compress=False, chaining=True, auto_cut=True, end_margin=14
            ),
        },
    }


def test_protocol_matches_golden_file():
    current = snapshot()
    if os.environ.get("UPDATE_GOLDEN"):
        GOLDEN.write_text(json.dumps(current, indent=2) + "\n")
    assert current == json.loads(GOLDEN.read_text())
