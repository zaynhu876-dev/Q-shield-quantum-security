"""Input contracts shared by the research UI and JSON API."""
import math

from flask import current_app
from werkzeug.exceptions import BadRequest


SCENARIOS = {
    "Legitimate Communication": "Start with a baseline. Alice sends a valid state to Bob through a noisy channel.",
    "Intercept & Resend": "See how an intermediate measurement can disturb the state Bob receives.",
    "Signature Forgery": "Compare an altered signature state with the one the verifier expects.",
    "Replay Attack": "Check how the ledger flags a previously used token, even with few measurement errors.",
    "Impersonation": "See what happens when the simulated signer lacks the shared quantum state.",
    "Channel Manipulation": "Simulate a disturbed link. This scenario raises the effective noise above the baseline.",
}
BASES = ("Z", "X", "Y")
BACKENDS = ("Local Qiskit Aer Simulator", "IBM Quantum Hardware")
STATUSES = ("SECURE", "SUSPICIOUS", "ATTACK DETECTED", "SIGNATURE INVALID", "REPLAY DETECTED")


def choice(data, key, allowed, *, upper=False):
    value = data.get(key, next(iter(allowed)))
    if isinstance(value, str) and upper:
        value = value.upper()
    if not isinstance(value, str) or value not in allowed:
        raise BadRequest(f"Choose a valid {key.replace('_', ' ')}.")
    return value


def number(data, key, maximum, *, default=0, minimum=0, integer=False):
    value = data.get(key, default)
    try:
        result = float(value)
    except (ValueError, TypeError, OverflowError):
        result = math.nan
    if (isinstance(value, bool) or not minimum <= result <= maximum
            or (integer and not result.is_integer())):
        kind = "whole number" if integer else "number"
        raise BadRequest(f"Enter a {kind} from {minimum} to {maximum:g} for {key.replace('_', ' ')}.")
    return int(result) if integer else result


def shot_count(data):
    config = current_app.config
    return number(data, "shots", config["MAX_SHOTS"], minimum=config["MIN_SHOTS"],
                  default=config["DEFAULT_SHOTS"], integer=True)


def angles(data, theta=0, phi=0):
    # Allow sliders rounded to four decimal places at π and 2π.
    return (number(data, "theta", 3.1416, default=theta),
            number(data, "phi", 6.2832, default=phi))
