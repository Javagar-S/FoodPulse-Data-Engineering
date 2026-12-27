"""Read-only upload column inspection, independent of sales validation."""
import csv
import io
import zipfile
from datetime import date, datetime, time
from pathlib import Path

MAX_BYTES = 10 * 1024 * 1024
MAX_UNCOMPRESSED = 64 * 1024 * 1024
MAX_COLUMNS = 256
MAX_SAMPLE = 10
MAX_CELL = 4096


def _header(values):
    values = list(values)
    # Ignore trailing blank columns in Excel formatting.
    while values and values[-1] in (None, ""):
        values.pop()
    if not values or len(values) > MAX_COLUMNS:
        raise ValueError("File must have 1–256 columns")
    if any(not isinstance(v, str) or not v.strip() or len(v) > 256 for v in values):
        raise ValueError("Column names must be non-empty text (maximum 256 characters)")
    if len(set(values)) != len(values):
        raise ValueError("Spreadsheet contains duplicate column names")
    return values


def _cell(value):
    if value is None:
        return ""
    if isinstance(value, (datetime, date, time)):
        return value.isoformat()
    return str(value)[:MAX_CELL]


def _sample(values, width):
    return [_cell(v) for v in list(values)[:width]] + [""] * max(0, width-len(values))


def inspect_upload(payload, filename):
    if not payload or len(payload) > MAX_BYTES:
        raise ValueError("Select a non-empty file of at most 10 MB")
    suffix = Path(filename or "").suffix.lower()
    if suffix == ".csv":
        try:
            text = payload.decode("utf-8-sig")
        except UnicodeDecodeError as exc:
            raise ValueError("Save CSV as UTF-8 and retry") from exc
        try:
            reader = csv.reader(io.StringIO(text, newline=""), strict=True)
            raw_header = next(reader, None)
            columns = _header(raw_header or [])
            sample = []
            count = 0
            for row in reader:
                if not any(str(v).strip() for v in row):
                    continue
                if len(row) > len(columns) and any(row[len(columns):]):
                    raise ValueError("A CSV record contains more cells than its header")
                count += 1
                if len(sample) < MAX_SAMPLE:
                    sample.append(_sample(row, len(columns)))
            return {"columns": columns, "preview_rows": sample, "total_rows": count}
        except csv.Error as exc:
            raise ValueError("Invalid CSV format; check delimiters and quotes") from exc
    if suffix != ".xlsx":
        raise ValueError("Only CSV and XLSX files are supported")
    try:
        with zipfile.ZipFile(io.BytesIO(payload)) as archive:
            info = archive.infolist()
            if len(info) > 2048 or sum(item.file_size for item in info) > MAX_UNCOMPRESSED:
                raise ValueError("Workbook is too large after decompression")
            if any(item.flag_bits & 1 for item in info):
                raise ValueError("Password-protected workbooks are not supported")
        from openpyxl import load_workbook
        workbook = load_workbook(io.BytesIO(payload), read_only=True, data_only=True, keep_links=False)
        try:
            if not workbook.worksheets:
                raise ValueError("Workbook has no worksheets")
            sheet = workbook.worksheets[0]
            if sheet.max_column is not None and sheet.max_column > MAX_COLUMNS:
                raise ValueError("Workbook exceeds the supported column limit")
            rows = sheet.iter_rows(min_row=1, max_row=MAX_SAMPLE+1, max_col=sheet.max_column or MAX_COLUMNS, values_only=True)
            columns = _header(next(rows, ()) or ())
            sample = [_sample(row, len(columns)) for row in rows if any(v not in (None, "") for v in row)]
            return {"columns": columns, "preview_rows": sample, "total_rows": None}
        finally:
            workbook.close()
    except ValueError:
        raise
    except Exception as exc:
        raise ValueError("Unable to read XLSX workbook") from exc
