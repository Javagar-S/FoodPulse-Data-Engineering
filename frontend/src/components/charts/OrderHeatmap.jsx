export default function OrderHeatmap({
  data = [],
  onSelect,
}) {

  const weekdays = [
    'Mon',
    'Tue',
    'Wed',
    'Thu',
    'Fri',
    'Sat',
    'Sun',
  ]

  const hours = Array.from(
    { length: 24 },
    (_, index) => index
  )

  const records = Array.isArray(data) ? data : []

  const lookup = new Map(
    records.map((row) => [
      `${row.weekday}-${row.hour}`,
      Number(row.total_orders) || 0,
    ])
  )

  const maximum = Math.max(
    1,
    ...records.map(
      (row) => Number(row.total_orders) || 0
    )
  )

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">

      <h2 className="font-semibold">
        Order activity heatmap
      </h2>

      <p className="mt-1 text-xs text-slate-500">
        Identify busy operating hours.
        Select a cell to inspect the order count.
      </p>

      <div className="mt-6 overflow-x-auto">

        <div className="min-w-[760px]">

          <div className="mb-2 flex gap-1">

            <div className="w-10 shrink-0" />

            {hours.map((hour) => (
              <div
                key={hour}
                className="flex-1 text-center text-[10px] text-slate-500"
              >
                {hour}
              </div>
            ))}

          </div>

          {weekdays.map((day, index) => (
            <div
              key={day}
              className="mb-1 flex items-center gap-1"
            >

              <span className="w-10 shrink-0 text-xs text-slate-500">
                {day}
              </span>

              {hours.map((hour) => {

                const count =
                  lookup.get(`${index + 1}-${hour}`) || 0

                return (
                  <button
                    key={hour}
                    type="button"
                    title={`${day} ${hour}:00 — ${count} orders`}
                    aria-label={`${day} ${hour}:00, ${count} orders`}
                    onClick={() =>
                      onSelect?.({
                        title: `${day} ${hour}:00`,
                        rows: [
                          ['Completed orders', count],
                        ],
                      })
                    }
                    className="h-7 flex-1 rounded-sm hover:ring-2 hover:ring-teal-700"
                    style={{
                      backgroundColor: count
                        ? `rgba(13,148,136,${0.2 + 0.8 * count / maximum})`
                        : '#f1f5f9',
                    }}
                  />
                )
              })}

            </div>
          ))}

        </div>
      </div>

      <div className="mt-4 flex items-center justify-end gap-2 text-xs text-slate-500">

        Fewer orders

        {[0.1, 0.3, 0.5, 0.7, 1].map((opacity) => (
          <div
            key={opacity}
            className="h-4 w-4 rounded-sm"
            style={{
              backgroundColor:
                `rgba(13,148,136,${opacity})`,
            }}
          />
        ))}

        More orders

      </div>

    </section>
  )
}