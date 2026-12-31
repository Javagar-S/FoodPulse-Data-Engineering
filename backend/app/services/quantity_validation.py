"""Opt-in validation for new/edited quantities; does not modify stored data."""
from decimal import Decimal, InvalidOperation

DISCRETE = {'piece', 'pieces', 'pc', 'pcs', 'unit', 'units', 'count', 'each'}


def validate_quantity(value, unit='', *, purpose='stock', allow_zero=False):
    if isinstance(value, bool):
        raise ValueError('Quantity must be numeric')
    try:
        n = Decimal(str(value))
    except (InvalidOperation, ValueError, TypeError):
        raise ValueError('Quantity must be numeric') from None
    if not n.is_finite() or n < 0 or (not allow_zero and n == 0):
        raise ValueError('Quantity must be finite and positive' if not allow_zero else 'Quantity must be finite and non-negative')
    whole = purpose == 'sale' or (str(unit).strip().lower() in DISCRETE and purpose != 'recipe')
    if whole and n != n.to_integral_value():
        raise ValueError('This item requires a whole-number quantity')
    if not whole and n.as_tuple().exponent < -4:
        # Trailing zeros are allowed; compare exactly without changing the value.
        digits = n.as_tuple().digits
        places = -n.as_tuple().exponent
        trailing = 0
        for digit in reversed(digits):
            if digit != 0:
                break
            trailing += 1
        if n != 0 and places - trailing > 4:
            raise ValueError('Use no more than four decimal places')
    return n
