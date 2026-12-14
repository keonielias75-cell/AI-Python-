"""Each topic module defines NAME, ICON and SYSTEM_PROMPT for one chat mode."""
from . import code, drawling, math, Nudes, Pyschology

MODES = {
    "code": code,
    "math": math,
    "drawing": drawling,
    "nudes": Nudes,
    "psychology": Pyschology,
}
