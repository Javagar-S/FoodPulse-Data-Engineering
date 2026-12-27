
import { useRef, useState } from 'react'

import {
  UploadCloud,
  FileSpreadsheet,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  LoaderCircle,
  Download,
  AlertTriangle,
} from 'lucide-react'

import { importsApi } from '../../api/imports'
import { exportCsv } from '../../utils/exportCsv'
import { dataQualityApi } from '../../api/dataQuality'
import DataQualityReport from './DataQualityReport'
import { parseQuality, canonicalMapping, canImportCleaned } from '../../utils/qualityContract'

import { fields, automaticMapping, parsePreview, backendMapping, normalizeBatch, parseValidation } from '../../utils/importMapping'

export default function ImportWizard({
  channels,
  onImported,
}) {
  const [step, setStep] = useState(1)

  const [source, setSource] = useState(
    channels[0]?.code || ''
  )

  const [file, setFile] = useState(null)
  const [columns, setColumns] = useState([])
  const [preview, setPreview] = useState([])

  const [mapping, setMapping] = useState({})
  const [rowCount, setRowCount] = useState(null)

  const [result, setResult] = useState(null)
  const [validation, setValidation] = useState(null)
  const [quality, setQuality] = useState(null)
  const [dateFormat, setDateFormat] = useState('DMY')

  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [dragging, setDragging] = useState(false)
  const [confirmed, setConfirmed] = useState(false)
  const [uncertain, setUncertain] = useState(false)
  const inFlight = useRef(false)

  const requiredFields =
    fields.filter(field => field.required)

  const missing = requiredFields.filter(
    field => !mapping[field.key]
  )

  const mappedColumns =
    Object.values(mapping).filter(Boolean)

  const duplicateMapping =
    new Set(mappedColumns).size !== mappedColumns.length

  const chooseFile = selected => {
    if (!selected || busy || inFlight.current) return

    setError('')

    if (!/\.(csv|xlsx)$/i.test(selected.name)) {
      setFile(null)
      setError('Select a CSV or XLSX file.')
      return
    }

    if (!selected.size || selected.size > 10 * 1024 * 1024) {
      setFile(null)
      setError('Select a non-empty file of at most 10 MB.')
      return
    }

    setValidation(null)
    setQuality(null)
    setConfirmed(false)
    setFile(selected)
    setColumns([])
    setPreview([])
    setMapping({})
    setRowCount(null)
  }

  const readFile = async () => {
    if (!file || !source || busy || inFlight.current) return

    inFlight.current = true

    setBusy(true)
    setError('')

    try {
      const response = await importsApi.inspectColumns(file)

      const { columns: detectedColumns, rows, totalRows } = parsePreview(response)
      setColumns(detectedColumns)
      setPreview(rows)
      setRowCount(totalRows)
      setMapping(automaticMapping(detectedColumns))

      setStep(3)

    } catch (err) {

      setError(
        err.response?.data?.message ||
        err.response?.data?.error ||
        err.message ||
        'Unable to read the file.'
      )

    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }

  const validateFile = async () => {
    if (!file || !source || missing.length || duplicateMapping || inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setError('')
    setValidation(null)
    setQuality(null)
    setConfirmed(false)
    try {
      const response = await dataQualityApi.validate(file, source, backendMapping(mapping, columns), dateFormat)
      const report = parseQuality(response)
      setQuality(report)
      setRowCount(report.source_rows)
      setStep(4)
      if (report.rejected_rows === 0 && report.candidate_orders > 0 && typeof report.cleaned_csv === 'string') {
        const cleaned = new File([report.cleaned_csv], 'cleaned_' + file.name.replace(/\.(csv|xlsx)$/i, '') + '.csv', { type: 'text/csv' })
        const validated = parseValidation(await importsApi.preview(cleaned, source, canonicalMapping))
        setValidation(validated)
      }
    } catch (err) {
      setError(err.response?.data?.message || err.response?.data?.error || err.message || 'Cleaning or validation failed.')
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }

  const submitImport = async () => {
    if (
      busy ||
      inFlight.current ||
      uncertain ||
      !file ||
      !source ||
      !confirmed ||
      !canImportCleaned(quality, validation) ||
      missing.length ||
      duplicateMapping
    ) return

    inFlight.current = true
    setBusy(true)
    setError('')

    try {

      // The exact normalized CSV reviewed by the server is imported, not the original upload.
      const cleaned = new File([quality.cleaned_csv], 'cleaned_' + file.name.replace(/\.(csv|xlsx)$/i, '') + '.csv', { type: 'text/csv' })
      const response = await importsApi.importSales(cleaned, source, canonicalMapping)
      setResult(normalizeBatch(response))
      setStep(5)

      onImported?.()

    } catch (err) {

      setUncertain(true)
      setConfirmed(false)
      onImported?.()
      const message = err.response?.data?.message || err.response?.data?.error || err.response?.data?.msg || err.message
      setError((typeof message === 'string' ? message + ' ' : '') + 'Import outcome not confirmed. Check import history and existing orders before retrying.')

    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }

  const reset = () => {
    setStep(1)
    setFile(null)
    setColumns([])
    setPreview([])
    setMapping({})
    setResult(null)
    setValidation(null)
    setQuality(null)
    setDateFormat('DMY')
    setRowCount(null)
    setConfirmed(false)
    setUncertain(false)
    setError('')
  }

  const downloadTemplate = () => {
    exportCsv(
      'foodpulse_sales_template.csv',
      fields.map(field => field.key),
      []
    )
  }

  const primary =
    'flex items-center justify-center gap-2 rounded-lg bg-brand-600 px-5 py-3 font-medium text-white disabled:opacity-40'

  const secondary =
    'flex items-center gap-2 rounded-lg border px-4 py-3 text-sm'

  return (
    <section className="space-y-6 rounded-xl border bg-white p-5">

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">
            Import historical sales
          </h2>

          <p className="text-sm text-slate-500">
            Bring your existing reports into FoodPulse.
          </p>
        </div>

        <button
          onClick={downloadTemplate}
          className={secondary}
        >
          <Download size={17} />
          CSV template
        </button>
      </div>

      <div className="grid grid-cols-5 gap-2">

        {[
          'Source',
          'Upload',
          'Mapping',
          'Review',
          'Result',
        ].map((label, index) => (
          <div
            key={label}
            className="flex flex-col items-center gap-2"
          >
            <div className={`flex h-9 w-9 items-center justify-center rounded-full ${
              step >= index + 1
                ? 'bg-brand-600 text-white'
                : 'bg-slate-100 text-slate-500'
            }`}>
              {step > index + 1
                ? <CheckCircle2 size={20} />
                : index + 1}
            </div>

            <span className="text-xs">
              {label}
            </span>
          </div>
        ))}

      </div>

      {/* STEP 1: SOURCE */}

      {step === 1 && (
        <div className="space-y-5">

          <h3 className="font-semibold">
            Where are these sales from?
          </h3>

          <div className="grid gap-3 sm:grid-cols-2">

            {channels.map(channel => (
              <button
                key={channel.id}
                onClick={() => setSource(channel.code)}
                className={`rounded-xl border p-5 text-left ${
                  source === channel.code
                    ? 'border-brand-600 bg-brand-50'
                    : 'border-slate-200'
                }`}
              >
                <p className="font-semibold">
                  {channel.name}
                </p>

                <p className="mt-2 text-xs text-slate-500">
                  Current configured commission:
                  {' '}{channel.commission_rate}%
                </p>
              </button>
            ))}

          </div>

          <p className="text-xs text-slate-500">
            Imported orders use the historical commission
            amount from the uploaded report.
          </p>

          <button
            disabled={!source}
            onClick={() => setStep(2)}
            className={primary}
          >
            Continue
            <ArrowRight size={18} />
          </button>

        </div>
      )}

      {/* STEP 2: UPLOAD */}

      {step === 2 && (
        <div className="space-y-5">

          <label
            onDragOver={event => {
              event.preventDefault()
              if (!busy) setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={event => {
              event.preventDefault()
              setDragging(false)
              chooseFile(event.dataTransfer.files[0])
            }}
            className={`flex min-h-64 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-6 text-center ${
              dragging
                ? 'border-brand-600 bg-brand-50'
                : 'border-slate-300'
            }`}
          >
            <UploadCloud
              size={48}
              className="text-brand-600"
            />

            <p className="mt-4 font-semibold">
              Drop your sales report here
            </p>

            <p className="mt-2 text-sm text-slate-500">
              Or click to browse
            </p>

            <p className="mt-2 text-xs text-slate-400">
              CSV or XLSX · Maximum 10 MB
            </p>

            <input
              type="file"
              accept=".csv,.xlsx"
              disabled={busy}
              className="sr-only"
              onChange={event =>
                chooseFile(event.target.files[0])
              }
            />
          </label>

          {file && (
            <div className="flex items-center gap-3 rounded-lg border p-4">
              <FileSpreadsheet className="text-green-700" />

              <div>
                <p className="text-sm font-semibold">
                  {file.name}
                </p>

                <p className="text-xs text-slate-500">
                  {(file.size / 1024).toFixed(1)} KB
                </p>
              </div>
            </div>
          )}

          <div className="flex justify-between">

            <button
              disabled={busy}
              onClick={() => setStep(1)}
              className={secondary}
            >
              <ArrowLeft size={17} />
              Back
            </button>

            <button
              disabled={!file || busy}
              onClick={readFile}
              className={primary}
            >
              {busy
                ? <LoaderCircle className="animate-spin" />
                : <ArrowRight size={17} />}

              {busy ? 'Reading file...' : 'Read file'}
            </button>

          </div>
        </div>
      )}

      {/* STEP 3: MAPPING */}

      {step === 3 && (
        <div className="space-y-5">

          <div className="flex flex-wrap items-center justify-between gap-3">

            <h3 className="font-semibold">
              Match spreadsheet columns
            </h3>

            <button
              disabled={busy}
              onClick={() => setMapping(automaticMapping(columns))}
              className="text-sm text-brand-700"
            >
              Auto-map columns
            </button>

          </div>

          <p className="text-sm text-slate-500">
            Confirm each suggested match. A similar
            column name does not always mean the same thing.
          </p>

          <label className="block text-sm font-medium">
            Format of dates in this report
            <select value={dateFormat} disabled={busy} onChange={e => { setDateFormat(e.target.value); setQuality(null); setValidation(null); setConfirmed(false) }} className="mt-2 w-full rounded-lg border border-slate-200 p-3 text-sm">
              <option value="DMY">DD/MM/YYYY — Indian date format</option>
              <option value="MDY">MM/DD/YYYY — US date format</option>
            </select>
          </label>
          <p className="text-xs text-slate-500">ISO dates are recognized automatically. Dates without an offset are interpreted as IST. Confirm the source date convention before validation.</p>

          {fields.map(field => (
            <div
              key={field.key}
              className="grid items-center gap-3 rounded-lg border p-3 sm:grid-cols-2"
            >
              <div>
                <p className="text-sm font-medium">
                  {field.label}

                  {field.required && (
                    <span className="text-red-500">
                      {' *'}
                    </span>
                  )}
                </p>

                <p className="text-xs text-slate-500">
                  {field.key}
                </p>
              </div>

              <select
                value={mapping[field.key] || ''}
                disabled={busy}
                onChange={event =>
                  setMapping(old => ({
                    ...old,
                    [field.key]: event.target.value,
                  }))
                }
                className="rounded-lg border p-3 text-sm"
              >
                <option value="">Not mapped</option>

                {columns.map(column => (
                  <option
                    key={column}
                    value={column}
                  >
                    {column}
                  </option>
                ))}

              </select>
            </div>
          ))}

          <div className="rounded-lg bg-slate-50 p-4 text-sm">

            {requiredFields.length - missing.length}
            {' of '}
            {requiredFields.length}
            {' required fields mapped'}

            {duplicateMapping && (
              <p className="mt-2 text-red-600">
                A spreadsheet column is mapped more than once.
              </p>
            )}

          </div>

          <div className="flex justify-between">

            <button
              disabled={busy}
              onClick={() => setStep(2)}
              className={secondary}
            >
              Back
            </button>

            <button
              disabled={
                missing.length > 0 ||
                duplicateMapping || busy
              }
              onClick={validateFile}
              className={primary}
            >
              {busy ? 'Validating report...' : 'Validate and review'}
              {busy ? <LoaderCircle className="animate-spin" size={17} /> : <ArrowRight size={17} />}
            </button>

          </div>

        </div>
      )}

      {/* STEP 4: REVIEW */}

      {step === 4 && quality && (
        <div className="space-y-5">

          <h3 className="font-semibold">
            Review mapped sales data
          </h3>

          <div className="grid gap-3 sm:grid-cols-3">

            {[
              ['Source', source],
              ['File', file?.name],
              ['Source rows', rowCount ?? 'Not reported'],
            ].map(([label, value]) => (
              <div
                key={label}
                className="rounded-lg border p-3"
              >
                <p className="text-xs text-slate-500">
                  {label}
                </p>

                <p className="mt-2 break-all font-semibold">
                  {value}
                </p>
              </div>
            ))}

          </div>

          <DataQualityReport key={dateFormat + file?.name} report={quality} />

          {validation && <>
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              ['Valid orders', validation.valid_orders, 'text-green-700'],
              ['Duplicates', validation.duplicate_orders, 'text-amber-700'],
              ['Rejected orders', validation.rejected_orders, 'text-red-700'],
            ].map(([label, count, color]) => (
              <div key={label} className="rounded-lg border border-slate-200 p-4">
                <p className="text-sm text-slate-500">{label}</p>
                <p className={'mt-2 text-2xl font-semibold ' + color}>{count}</p>
              </div>
            ))}
          </div>
          {validation.errors.length > 0 && (
            <section className="rounded-lg bg-red-50 p-4">
              <h4 className="font-semibold text-red-800">Rejected orders</h4>
              <ul className="mt-2 space-y-2 text-sm text-red-900">
                {validation.errors.slice(0, 100).map((item, index) => <li key={index}><strong>{item.external_order_id ?? 'Unknown order'}</strong>: {item.reason ?? 'Invalid record'} {Array.isArray(item.rows) && item.rows.length ? '(rows ' + item.rows.join(', ') + ')' : ''}</li>)}
              </ul>
              {validation.errors.length > 100 && <p className="mt-2 text-xs">Showing first 100 rejection details.</p>}
            </section>
          )}
          {validation.duplicates.length > 0 && (
            <section className="rounded-lg bg-amber-50 p-4 text-sm text-amber-900">
              <h4 className="font-semibold">Duplicate orders</h4>
              <ul className="mt-2 space-y-1">{validation.duplicates.slice(0, 100).map((item, index) => <li key={index}>{typeof item === 'object' ? item.external_order_id ?? JSON.stringify(item) : String(item)}</li>)}</ul>
            </section>
          )}
          {validation.preview.length > 0 && (
            <div className="overflow-x-auto">
              <h4 className="mb-2 font-semibold">Validated order preview</h4>
              <table className="w-full whitespace-nowrap text-left text-sm">
                <thead className="bg-slate-50"><tr>{['Order', 'Date', 'Items', 'Gross amount'].map(label => <th key={label} className="p-3">{label}</th>)}</tr></thead>
                <tbody>{validation.preview.slice(0, 10).map((order, index) => <tr key={index} className="border-b"><td className="p-3">{order.external_order_id}</td><td className="p-3">{order.order_date}</td><td className="p-3">{order.item_count}</td><td className="p-3">{order.gross_amount}</td></tr>)}</tbody>
              </table>
            </div>
          )}
          </>}

          <h4 className="font-semibold">Mapped spreadsheet sample</h4>
          <div className="overflow-x-auto">

            <table className="w-full whitespace-nowrap text-left text-sm">

              <thead className="bg-slate-50">
                <tr>
                  {fields.filter(
                    field => mapping[field.key]
                  ).map(field => (
                    <th
                      key={field.key}
                      className="p-3"
                    >
                      {field.label}
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody>
                {preview.slice(0, 10).map((row, index) => (
                  <tr key={index} className="border-b">

                    {fields.filter(
                      field => mapping[field.key]
                    ).map(field => (
                      <td key={field.key} className="p-3">
                        {String(
                          (
                            Array.isArray(row)
                              ? row[columns.indexOf(
                                  mapping[field.key]
                                )]
                              : row[mapping[field.key]]
                          ) ?? ''
                        )}
                      </td>
                    ))}

                  </tr>
                ))}
              </tbody>

            </table>

            {!preview.length && (
              <p className="py-6 text-sm text-slate-500">
                The preview endpoint returned no sample rows.
              </p>
            )}

          </div>

          <div className="flex gap-3 rounded-lg bg-amber-50 p-4 text-sm text-amber-800">

            <AlertTriangle className="shrink-0" />

            <div>
              <p className="font-semibold">
                Before importing
              </p>

              <p className="mt-2">
                FoodPulse cleans formatting, but never guesses missing required costs
                or unknown items. Correct every rejected row before import.
                The existing Flask preview and final import independently verify
                the normalized CSV. Duplicates can be skipped.
              </p>

              <p className="mt-2">
                Historical imports are intended not to modify current stock. Verify this behavior against the existing backend before processing real reports.
              </p>
            </div>

          </div>

          {!canImportCleaned(quality, validation) && <p className="rounded-lg bg-slate-100 p-3 text-sm">Import unavailable: resolve all quality issues, confirm there are new orders, and ensure server validation succeeds.</p>}

          <label className="flex items-start gap-3 text-sm">

            <input
              type="checkbox"
              checked={confirmed}
              disabled={busy || !canImportCleaned(quality, validation)}
              onChange={event =>
                setConfirmed(event.target.checked)
              }
              className="mt-1 accent-teal-600"
            />

            I reviewed the source, mapping, normalized values and server validation.
            Missing optional expenses genuinely mean zero in this report.

          </label>

          <div className="flex justify-between">

            <button
              disabled={busy || uncertain}
              onClick={() => { setStep(3); setConfirmed(false); setQuality(null); setValidation(null) }}
              className={secondary}
            >
              Back
            </button>

            <button
              disabled={!confirmed || busy || uncertain || !canImportCleaned(quality, validation)}
              onClick={submitImport}
              className={primary}
            >
              {busy && (
                <LoaderCircle className="animate-spin" />
              )}

              {busy ? 'Importing...' : 'Confirm import'}
            </button>

          </div>

        </div>
      )}

      {/* STEP 5: RESULT */}

      {step === 5 && result && (
        <div className="space-y-5">

          <div className="rounded-xl bg-brand-50 p-5">

            <h3 className="text-lg font-semibold">
              Import results
            </h3>

            <p className="mt-2 text-sm">
              Review the server's reported import outcome.
            </p>

            <p className="mt-2 text-sm font-medium">
              Status: {result.status ?? 'Response received — verify counts'}
            </p>

          </div>

          <div className="grid gap-3 sm:grid-cols-3">

            {[
              ['Imported orders', result.imported_orders],
              ['Duplicate orders', result.duplicate_orders],
              ['Rejected orders', result.rejected_orders],
            ].map(([label, value]) => (
              <div
                key={label}
                className="rounded-lg border p-4"
              >
                <p className="text-sm text-slate-500">
                  {label}
                </p>

                <p className="mt-2 text-3xl font-bold">
                  {value ?? '—'}
                </p>
              </div>
            ))}

          </div>

          {result.errors != null && (
            <section className="space-y-3">

              <h3 className="font-semibold">
                Validation feedback
              </h3>

              <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-4 text-xs">
                {JSON.stringify(result.errors, null, 2)}
              </pre>

            </section>
          )}

          <p className="text-sm text-slate-500">
            Successfully imported sales become available
            in the operational Sales page. Warehouse
            analytics require a successful ETL refresh.
          </p>

          <button
            onClick={reset}
            className={primary}
          >
            Import another report
          </button>

        </div>
      )}

      {uncertain && (
        <div className="rounded-lg bg-amber-50 p-4 text-sm text-amber-900">
          Check the Import history tab and operational orders first. Do not resend this file until the outcome is known.
          <button type="button" className="mt-3 block font-medium text-brand-700" onClick={reset}>Start a new import after reviewing history</button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-lg bg-red-50 p-4 text-sm text-red-700"
        >
          {String(error)}
        </div>
      )}

    </section>
  )
}

