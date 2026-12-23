"""Check the desktop GUI without a window."""

from unittest.mock import MagicMock, patch

import pytest

ptgui = pytest.importorskip("ptgui", reason="needs tkinter", exc_type=ImportError)


class InlineThread:
    def __init__(self, target, **_kwargs):
        self.start = target


@pytest.mark.parametrize("no_print", [True, False])
def test_the_no_print_checkbox_reaches_the_job(no_print):
    app = MagicMock(_busy=False)
    app.vars = {
        "comport": MagicMock(**{"get.return_value": "x"}),
        "no_print": MagicMock(**{"get.return_value": no_print}),
    }
    with patch.object(ptgui, "printlabel"), patch.object(ptgui.threading, "Thread", InlineThread):
        ptgui.LabelGUI._do_print(app)
    app._make_args.assert_called_once_with(no_print=no_print)
