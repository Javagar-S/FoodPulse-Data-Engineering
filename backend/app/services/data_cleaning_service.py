
import re
import csv
import io

from datetime import datetime, timezone, timedelta
from decimal import Decimal, InvalidOperation

import pandas as pd

TIMEZONE = timezone(timedelta(hours=5, minutes=30))
MAX_ROWS = 10000
MAX_BYTES = 10 * 1024 * 1024

REQUIRED_COLUMNS = [
    "external_order_id",
    "order_date",
    "sku",
    "quantity",
    "unit_price",
    "unit_food_cost",
    "order_type"
]

OPTIONAL_COLUMNS = [
    "discount_amount",
    "commission_amount",
    "packaging_cost",
    "tax_amount"
]

ALL_COLUMNS = REQUIRED_COLUMNS + OPTIONAL_COLUMNS

MONEY_COLUMNS = [
    "unit_price",
    "unit_food_cost",
    *OPTIONAL_COLUMNS
]


def read_dataset(file):
    # Reuse Phase 7's bounded header inspection (no DB access).
    from .import_column_service import inspect_upload

    file.stream.seek(0)
    payload = file.stream.read(MAX_BYTES + 1)
    info = inspect_upload(payload, file.filename)
    filename = file.filename.lower()
    if info["total_rows"] is not None and info["total_rows"] > MAX_ROWS:
        raise ValueError("Maximum supported import size is 10,000 rows")
    try:
        if filename.endswith(".csv"):
            frame = pd.read_csv(io.BytesIO(payload), dtype=str, keep_default_na=False,
                                encoding="utf-8-sig", skip_blank_lines=False, nrows=MAX_ROWS + 1)
        else:
            frame = pd.read_excel(io.BytesIO(payload), dtype=str, keep_default_na=False,
                                  engine="openpyxl", nrows=MAX_ROWS + 1)
    except (ValueError, TypeError, UnicodeError, pd.errors.ParserError) as exc:
        raise ValueError("Unable to parse the spreadsheet") from exc
    if len(frame) > MAX_ROWS:
        raise ValueError("Maximum supported import size is 10,000 rows")
    if list(frame.columns) != info["columns"]:
        raise ValueError("Header names changed during parsing; fix the spreadsheet header")
    return frame.fillna("")


def clean_money(value, precision="0.01"):

    text = str(value).strip()

    text = re.sub(
        r"^(₹|INR|Rs\.?)\s*",
        "",
        text,
        flags=re.IGNORECASE
    )

    # Accept standard decimal numbers and valid
    # Western or Indian thousands grouping.
    pattern = (
        r"^[+-]?(?:"
        r"\d+|"
        r"\d{1,3}(?:,\d{3})+|"
        r"\d{1,2}(?:,\d{2})*,\d{3}"
        r")(?:\.\d+)?$"
    )

    if not re.fullmatch(pattern, text):
        raise ValueError("Invalid monetary value")

    try:

        amount = Decimal(text.replace(",", ""))

        if not amount.is_finite() or amount < 0:
            raise ValueError(
                "Amount must be finite and nonnegative"
            )

        rounded = amount.quantize(
            Decimal(precision)
        )

    except InvalidOperation:
        raise ValueError("Invalid monetary value")

    if rounded != amount:
        raise ValueError(
            "Amount contains unsupported decimal precision"
        )

    maximum = (
        Decimal("99999999.9999")
        if precision == "0.0001"
        else Decimal("9999999999.99")
    )

    if rounded > maximum:
        raise ValueError("Amount exceeds supported limit")

    return format(abs(rounded) if rounded == 0 else rounded, "f")


def clean_quantity(value):

    try:
        quantity = Decimal(str(value).strip())
    except InvalidOperation:
        raise ValueError("Quantity is not numeric")

    if (
        not quantity.is_finite()
        or quantity <= 0
        or quantity != quantity.to_integral_value()
        or quantity > 2147483647
    ):
        raise ValueError(
            "Quantity must be a positive whole number"
        )

    return str(int(quantity))


def clean_date(value, date_format="DMY"):

    text = str(value).strip()

    parsed = None

    try:

        parsed = datetime.fromisoformat(
            text.replace("Z", "+00:00")
        )

    except ValueError:
        pass

    if parsed is None:

        date_patterns = (
            ["%d/%m/%Y", "%d-%m-%Y"]
            if date_format == "DMY"
            else ["%m/%d/%Y", "%m-%d-%Y"]
        )

        for pattern in date_patterns:

            for suffix in [
                "",
                " %H:%M",
                " %H:%M:%S"
            ]:

                try:
                    parsed = datetime.strptime(
                        text,
                        pattern + suffix
                    )
                    break

                except ValueError:
                    continue

            if parsed is not None:
                break

    if parsed is None:
        raise ValueError("Invalid date format")

    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=TIMEZONE)

    parsed = parsed.astimezone(TIMEZONE)

    if parsed > datetime.now(TIMEZONE):
        raise ValueError("Order date is in the future")

    if not 2020 <= parsed.year <= 2035:
        raise ValueError(
            "Date falls outside the warehouse date range"
        )

    return parsed.isoformat()


def clean_order_type(value):

    text = str(value).strip().upper()

    text = re.sub(r"[\s-]+", "_", text)

    aliases = {
        "DINEIN": "DINE_IN",
        "DINE_IN": "DINE_IN",
        "TAKE_AWAY": "TAKEAWAY",
        "TAKEAWAY": "TAKEAWAY",
        "DELIVERY": "DELIVERY"
    }

    if text not in aliases:
        raise ValueError("Unknown order type")

    return aliases[text]


def normalize_frame(frame, mapping, sku_codes, find_existing, date_format="DMY"):
    """Pure normalization; caller supplies restaurant-scoped lookup results."""
    frame = frame.copy().fillna("")
    source_rows = len(frame)
    nonempty = frame.apply(lambda col: col.astype(str).str.strip()).ne("").any(axis=1)
    frame = frame.loc[nonempty].copy()
    blank_rows = source_rows - len(frame)

    if date_format not in {"DMY", "MDY"}:
        raise ValueError("Invalid date format selection")

    if not isinstance(mapping, dict):
        raise ValueError("Invalid column mapping")

    if not all(
        isinstance(key, str) and isinstance(value, str)
        for key, value in mapping.items()
    ):
        raise ValueError("Invalid column mapping")

    if set(mapping) - set(frame.columns):
        raise ValueError("Mapped source column is missing")

    if set(mapping.values()) - set(ALL_COLUMNS):
        raise ValueError("Unsupported destination column")

    if len(set(mapping.values())) != len(mapping):
        raise ValueError("Duplicate destination mapping")

    frame = frame[list(mapping.keys())].rename(
        columns=mapping
    )

    missing_columns = [
        column
        for column in REQUIRED_COLUMNS
        if column not in frame.columns
    ]

    if missing_columns:
        raise ValueError(
            "Missing required columns: "
            + ", ".join(missing_columns)
        )

    for column in OPTIONAL_COLUMNS:
        if column not in frame.columns:
            frame[column] = ""

    frame = frame[ALL_COLUMNS]

    sku_lookup = {}
    for sku in sku_codes:
        if isinstance(sku, str) and sku:
            sku_lookup.setdefault(sku.upper(), []).append(sku)

    issues = []
    invalid_rows = set()
    cleaned_rows = set()
    invalid_order_ids = set()

    changes = {
        "whitespace_removed": 0,
        "currency_normalized": 0,
        "dates_standardized": 0,
        "sku_standardized": 0,
        "order_type_standardized": 0,
        "quantity_normalized": 0,
        "optional_values_defaulted": 0
    }

    def add_issue(index, field, message):

        invalid_rows.add(index)

        order_id = str(
            frame.at[index, "external_order_id"]
        ).strip()

        if order_id:
            invalid_order_ids.add(order_id)

        issues.append({
            "row": int(index) + 2,
            "order_id": order_id,
            "field": field,
            "message": message
        })

    def update(index, field, value, change_type):

        previous = str(frame.at[index, field])

        if previous != value:

            frame.at[index, field] = value
            cleaned_rows.add(index)
            changes[change_type] += 1

    for index in frame.index:

        # Step 1: trim whitespace.
        for field in ALL_COLUMNS:

            raw = str(frame.at[index, field])

            update(
                index,
                field,
                raw.strip(),
                "whitespace_removed"
            )

        # Step 2: mandatory values.
        for field in REQUIRED_COLUMNS:

            if not str(frame.at[index, field]).strip():

                add_issue(
                    index,
                    field,
                    "Required value is missing"
                )

        order_id = str(frame.at[index, "external_order_id"])
        if len(order_id) > 100 or re.match(r"^[=+@-]", order_id) or any(ord(c) < 32 for c in order_id):
            add_issue(index, "external_order_id", "Unsupported order reference: length or spreadsheet-unsafe prefix/control character")

        # Step 3: optional expense defaults.
        for field in OPTIONAL_COLUMNS:

            if frame.at[index, field] == "":

                update(
                    index,
                    field,
                    "0.00",
                    "optional_values_defaulted"
                )

        # Step 4: monetary normalization.
        for field in MONEY_COLUMNS:

            if frame.at[index, field] == "":
                continue

            try:

                update(
                    index,
                    field,
                    clean_money(
                        frame.at[index, field],
                        "0.0001"
                        if field == "unit_food_cost"
                        else "0.01"
                    ),
                    "currency_normalized"
                )

            except ValueError as error:

                add_issue(index, field, str(error))

        # Step 5: integer quantities.
        if frame.at[index, "quantity"]:

            try:

                update(
                    index,
                    "quantity",
                    clean_quantity(
                        frame.at[index, "quantity"]
                    ),
                    "quantity_normalized"
                )

            except ValueError as error:

                add_issue(
                    index,
                    "quantity",
                    str(error)
                )

        # Step 6: standardize date.
        if frame.at[index, "order_date"]:

            try:

                update(
                    index,
                    "order_date",
                    clean_date(
                        frame.at[index, "order_date"],
                        date_format
                    ),
                    "dates_standardized"
                )

            except ValueError as error:

                add_issue(
                    index,
                    "order_date",
                    str(error)
                )

        # Step 7: normalize order type.
        if frame.at[index, "order_type"]:

            try:

                update(
                    index,
                    "order_type",
                    clean_order_type(
                        frame.at[index, "order_type"]
                    ),
                    "order_type_standardized"
                )

            except ValueError as error:

                add_issue(
                    index,
                    "order_type",
                    str(error)
                )

        # Step 8: match SKU against the actual menu.
        sku = str(frame.at[index, "sku"])

        if sku:

            matches = sku_lookup.get(
                sku.upper(), []
            )

            if len(matches) == 1 and not re.match(r"^[=+@-]", matches[0]) and not any(ord(c) < 32 for c in matches[0]):

                update(
                    index,
                    "sku",
                    matches[0],
                    "sku_standardized"
                )

            else:

                add_issue(
                    index,
                    "sku",
                    "Unknown or ambiguous menu SKU"
                )

    # Step 9: validate order-level consistency.
    for order_id, group in frame.groupby(
        "external_order_id",
        sort=False
    ):

        if not order_id:
            continue

        if order_id in invalid_order_ids:
            continue

        header_columns = [
            "order_date",
            "order_type",
            *OPTIONAL_COLUMNS
        ]

        for field in header_columns:

            if group[field].nunique() > 1:

                add_issue(
                    group.index[0],
                    field,
                    "Conflicting values within the same order"
                )

        if order_id in invalid_order_ids:
            continue

        gross = sum(
            Decimal(row["quantity"])
            * Decimal(row["unit_price"])
            for _, row in group.iterrows()
        )

        if gross > Decimal("9999999999.99"):
            add_issue(group.index[0], "unit_price", "Order gross exceeds supported database limit")
            continue

        if Decimal(
            group.iloc[0]["discount_amount"]
        ) > gross:

            add_issue(
                group.index[0],
                "discount_amount",
                "Discount exceeds gross order value"
            )

    # Reject complete orders, not individual items.
    rejected_mask = (
        frame["external_order_id"].isin(
            invalid_order_ids
        )
        | frame.index.isin(invalid_rows)
    )

    candidates = frame.loc[
        ~rejected_mask
    ].copy()

    candidate_ids = candidates[
        "external_order_id"
    ].unique().tolist()

    # Step 10: detect existing database orders.
    existing_ids = set(find_existing(candidate_ids)) & set(candidate_ids)

    duplicate_mask = candidates[
        "external_order_id"
    ].isin(existing_ids)

    new_candidates = candidates.loc[
        ~duplicate_mask
    ].copy()

    # Preserve all normalized rows for the existing
    # import service to perform final validation.
    output = io.StringIO()

    frame.to_csv(
        output,
        index=False,
        quoting=csv.QUOTE_ALL
    )

    cleaned_csv = output.getvalue() if not bool(rejected_mask.any()) else None
    if cleaned_csv is not None and len(cleaned_csv.encode("utf-8")) > MAX_BYTES:
        raise ValueError("Normalized CSV exceeds 10 MB; split into complete orders")

    return {
        "source_rows": source_rows,
        "blank_rows_removed": blank_rows,
        "processed_rows": len(frame),

        "cleaned_rows": len(cleaned_rows),
        "unchanged_rows": len(frame) - len(cleaned_rows),

        "candidate_rows": len(new_candidates),
        "candidate_orders": int(
            new_candidates[
                "external_order_id"
            ].nunique()
        ),

        "duplicate_orders": len(existing_ids),
        "duplicate_rows": int(duplicate_mask.sum()),

        "rejected_rows": int(rejected_mask.sum()),
        "invalid_orders_with_id": len(invalid_order_ids),

        "changes": changes,
        "issues": issues[:500],
        "total_issues": len(issues),

        "preview": frame.head(10).to_dict(
            orient="records"
        ),

        "cleaned_csv": cleaned_csv
    }



def create_quality_report(file, mapping, source, restaurant_id, date_format="DMY"):
    from sqlalchemy import select
    from app.extensions import db
    from app.models import MenuItem, Order, SalesChannel

    source = str(source or "").strip().upper()
    channel = db.session.execute(select(SalesChannel).where(
        SalesChannel.code == source, SalesChannel.is_active.is_(True)
    )).scalar_one_or_none()
    if channel is None:
        raise ValueError("Invalid sales source")

    sku_codes = db.session.execute(select(MenuItem.sku).where(
        MenuItem.restaurant_id == restaurant_id, MenuItem.is_active.is_(True)
    )).scalars().all()

    def find_existing(ids):
        existing = set()
        for offset in range(0, len(ids), 1000):
            batch = ids[offset:offset + 1000]
            existing.update(db.session.execute(select(Order.external_order_id).where(
                Order.restaurant_id == restaurant_id, Order.channel_id == channel.id,
                Order.external_order_id.in_(batch)
            )).scalars().all())
        return existing

    frame = read_dataset(file)
    return normalize_frame(frame, mapping, sku_codes, find_existing, date_format)
