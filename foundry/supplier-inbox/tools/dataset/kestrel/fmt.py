"""Number and date formatting for English and German documents."""
from datetime import date
from decimal import Decimal

MONTHS_EN = ["January", "February", "March", "April", "May", "June", "July",
             "August", "September", "October", "November", "December"]


def money_en(x):
    return f"{Decimal(x):,.2f}"


def money_de(x):
    s = f"{Decimal(x):,.2f}"
    return s.replace(",", "§").replace(".", ",").replace("§", ".")


def money(x, lang):
    return money_de(x) if lang == "de" else money_en(x)


def date_en(iso):
    d = date.fromisoformat(iso)
    return f"{d.day} {MONTHS_EN[d.month - 1]} {d.year}"


def date_de(iso):
    d = date.fromisoformat(iso)
    return f"{d.day:02d}.{d.month:02d}.{d.year}"


def fdate(iso, lang):
    return date_de(iso) if lang == "de" else date_en(iso)


def qty(x, lang):
    s = f"{int(x):,}"
    return s.replace(",", ".") if lang == "de" else s
