"""Read-only, bounded first-sheet inspection for the import wizard."""
import csv
import io
import zipfile
from datetime import date, time
from pathlib import Path
from flask import request, jsonify
from app.services.auth_service import role_required, get_current_user

LIMIT = 10 * 1024 * 1024


def collect(records, is_csv):
    header = next(records, None)
    if not header or not any(str(c or '').strip() for c in header):
        raise ValueError('Put the column names in row 1. Remove title and blank rows above them.')
    if len(header) > 256 or any(len(str(c)) > 256 for c in header):
        raise ValueError('Use at most 256 columns and 256 characters per heading.')
    headers = [str(c if c is not None else '').strip() for c in header]
    rows, short, wide = [], [], []
    size = 0
    for number, record in enumerate(records, 2):
        if number > 10001:
            raise ValueError('Split the file into at most 10,000 rows per file. Keep each order together.')
        if len(record) > 256:
            raise ValueError(f'Row {number} has over 256 columns.')
        values = [v.isoformat() if isinstance(v, (date,time)) else str(v if v is not None else '') for v in record]
        if any(len(v)>32768 or '\x00' in v for v in values):
            raise ValueError(f'Row {number} contains an oversized or invalid cell. Use plain text or numbers.')
        size += sum(map(len,values))
        if size > 16*1024*1024:
            raise ValueError('Expanded data exceeds 16 million characters. Split the report by complete order.')
        if len(values)>len(headers) and any(v.strip() for v in values[len(headers):]):
            wide.append(number)
        if not any(v.strip() for v in values):
            rows.append([])
            continue
        if is_csv and len(values)<len(headers):
            short.append(number)
        rows.append(values[:len(headers)])
    if wide:
        raise ValueError('More values than headings on row(s) '+', '.join(map(str,wide[:12]))+
                         '. Add missing headings or quote cells containing commas. No columns were shifted.')
    if not any(rows):
        raise ValueError('No sales rows found under the headings.')
    return {'columns':headers,'rows':rows,'short':short}


def parse(payload, filename):
    if not payload or len(payload)>LIMIT:
        raise ValueError('Choose a nonempty CSV or XLSX up to 10 MB.')
    suffix = Path(filename).suffix.lower()
    if suffix=='.csv':
        try:
            text=payload.decode('utf-8-sig')
        except UnicodeDecodeError as exc:
            raise ValueError('Save the CSV as UTF-8, then upload it again.') from exc
        first=text.split('\n',1)[0]
        delimiters=',;\t|'
        counts=[len(next(csv.reader([first],delimiter=d),[])) for d in delimiters]
        if max(counts)<2 or counts.count(max(counts))>1:
            raise ValueError('Cannot identify the separator. Save as a comma-separated CSV with quoted headings or use XLSX.')
        reader=csv.reader(io.StringIO(text,newline=''),delimiter=delimiters[counts.index(max(counts))],strict=True)
        try:
            return collect(reader,True)
        except csv.Error as exc:
            raise ValueError(f'CSV near line {reader.line_num}: check quotes, separators and cell lengths.') from exc
    if suffix!='.xlsx':
        raise ValueError('Only CSV and XLSX files are supported.')
    try:
        from openpyxl import load_workbook
        with zipfile.ZipFile(io.BytesIO(payload)) as archive:
            info=archive.infolist()
            if len(info)>2048 or sum(entry.file_size for entry in info)>64*1024*1024 or any(entry.flag_bits&1 for entry in info):
                raise ValueError('Use an unlocked workbook under 64 MB expanded.')
        book=load_workbook(io.BytesIO(payload),read_only=True,data_only=False,keep_links=False)
        try:
            sheet=book.worksheets[0]
            if (sheet.max_column or 0)>256:
                raise ValueError('Remove unused formatted columns beyond column 256.')
            sheet.reset_dimensions()
            def records():
                for row in sheet.iter_rows():
                    for cell in row:
                        if cell.data_type in ('f','e'):
                            raise ValueError(f'Cell {cell.coordinate} contains a formula or Excel error. Paste values into a copy first.')
                    yield [c.value for c in row]
            result=collect(records(),False)
            result['sheet']=sheet.title
            result['sheets']=len(book.worksheets)
            return result
        finally:
            book.close()
    except ValueError:
        raise
    except Exception as exc:
        raise ValueError('Cannot read this workbook. Save a fresh XLSX or UTF-8 CSV.') from exc


@role_required('OWNER','MANAGER')
def prepare_import():
    user=get_current_user()
    if not user or not user.is_active:
        return jsonify(error='Sign in again.'),401
    file=request.files.get('file')
    if not file or not file.filename:
        return jsonify(error='Choose a report.'),400
    try:
        result=parse(file.stream.read(LIMIT+1),file.filename)
        response=jsonify(result)
        response.headers['Cache-Control']='no-store'
        return response
    except ValueError as exc:
        return jsonify(error=str(exc)),400
