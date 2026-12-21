"""Plan intentional errors before sending any data to the provider."""
from decimal import Decimal
from fractions import Fraction
import re


def error_count(rows, percent):
    # Avoid expanding a tiny decimal exponent into an enormous denominator.
    if not percent or Decimal(percent).adjusted() < -len(str(rows)):
        return 0
    return int(rows * Fraction(percent) / 100 + Fraction(1, 2))


def email_matches(value):
    return isinstance(value, str) and bool(re.fullmatch(r"[^@\s]+@[^@\s.]+(?:\.[^@\s.]+)+", value))


def email_column(col):
    return col.get("generation", {}).get("kind") == "internet.email"
