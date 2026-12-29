from datetime import date, datetime
from decimal import Decimal, ROUND_HALF_UP
from typing import Optional, Union


def format_inr(amount: Union[int, float, Decimal, None], include_decimals: bool = True) -> str:
    """Formats a numeric amount using Indian numbering (e.g. ₹35,00,000.00)."""
    if amount is None:
        amount = Decimal("0.00")
    val = Decimal(str(amount)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    negative = val < 0
    val = abs(val)
    whole, frac = f"{val:.2f}".split(".")
    if len(whole) > 3:
        last3 = whole[-3:]
        rest = whole[:-3]
        parts = []
        while len(rest) > 2:
            parts.insert(0, rest[-2:])
            rest = rest[:-2]
        if rest:
            parts.insert(0, rest)
        formatted_whole = ",".join(parts) + "," + last3
    else:
        formatted_whole = whole
    sign = "-" if negative else ""
    if include_decimals:
        return f"{sign}₹{formatted_whole}.{frac}"
    return f"{sign}₹{formatted_whole}"


def format_date_in(d: Optional[Union[date, datetime]]) -> str:
    if not d:
        return "-"
    return d.strftime("%d-%m-%Y")


_ONES = [
    "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
    "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen",
    "Seventeen", "Eighteen", "Nineteen",
]
_TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"]


def _two_digit_words(n: int) -> str:
    if n < 20:
        return _ONES[n]
    return f"{_TENS[n // 10]} {_ONES[n % 10]}".strip()


def _three_digit_words(n: int) -> str:
    hundreds = n // 100
    rem = n % 100
    parts = []
    if hundreds:
        parts.append(f"{_ONES[hundreds]} Hundred")
    if rem:
        parts.append(_two_digit_words(rem))
    return " ".join(parts)


def amount_to_indian_words(amount: Union[int, float, Decimal]) -> str:
    """Converts INR amount to Indian words: e.g. Rupees Thirty Five Thousand Only."""
    val = Decimal(str(amount)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    rupees = int(val)
    paise = int((val - rupees) * 100)
    if rupees == 0:
        rupee_str = "Zero"
    else:
        parts = []
        crore = rupees // 10000000
        rupees %= 10000000
        lakh = rupees // 100000
        rupees %= 100000
        thousand = rupees // 1000
        rupees %= 1000
        if crore:
            parts.append(f"{_three_digit_words(crore)} Crore")
        if lakh:
            parts.append(f"{_two_digit_words(lakh)} Lakh")
        if thousand:
            parts.append(f"{_two_digit_words(thousand)} Thousand")
        if rupees:
            parts.append(_three_digit_words(rupees))
        rupee_str = " ".join(parts)

    if paise > 0:
        return f"Rupees {rupee_str} and {_two_digit_words(paise)} Paise Only"
    return f"Rupees {rupee_str} Only"
