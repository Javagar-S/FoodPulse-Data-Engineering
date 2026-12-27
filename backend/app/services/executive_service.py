
from datetime import datetime, timedelta, date
from zoneinfo import ZoneInfo

from sqlalchemy import text

from app.warehouse import warehouse_engine
from app.services.warehouse_analytics_service import serialize_value


TIMEZONE = ZoneInfo("Asia/Kolkata")


def get_period(args):

    today = datetime.now(TIMEZONE).date()
    period = args.get("period", "month")

    if period == "today":
        start = end = today

    elif period == "week":
        start = today - timedelta(days=6)
        end = today

    elif period == "month":
        start = today - timedelta(days=29)
        end = today

    elif period == "year":
        start = today - timedelta(days=364)
        end = today

    elif period == "custom":
        try:
            start = date.fromisoformat(args["start_date"])
            end = date.fromisoformat(args["end_date"])
        except (ValueError, KeyError):
            raise ValueError("Invalid custom date range")

    else:
        raise ValueError("Invalid reporting period")

    if start > end or end > today:
        raise ValueError("Invalid reporting dates")

    if (end - start).days >= 366:
        raise ValueError("Maximum reporting range is 366 days")

    return start, end


def fetch_rows(connection, sql, params=None):

    rows = connection.execute(
        text(sql),
        params or {}
    ).mappings().all()

    return [
        {
            key: serialize_value(value)
            for key, value in row.items()
        }
        for row in rows
    ]


# Item-level analytical data allows category and dish filtering.
BASE_QUERY = """
WITH sales AS (
    SELECT
        o.order_id,
        o.restaurant_id,
        o.order_date AT TIME ZONE 'Asia/Kolkata'
            AS local_time,

        c.channel_id,
        c.channel_name,

        m.menu_item_id,
        m.dish_name,
        m.category_name,

        i.quantity,
        i.gross_sales,
        i.allocated_discount AS discounts,
        i.net_sales,
        i.food_cost,
        i.allocated_commission AS commission,
        i.allocated_packaging AS packaging,
        i.contribution_profit

    FROM core.fact_order_items i

    JOIN core.fact_orders o
        ON i.order_id = o.order_id
        AND i.restaurant_id = o.restaurant_id

    JOIN core.dim_channel c
        ON o.channel_id = c.channel_id

    JOIN core.dim_menu_item m
        ON i.menu_item_id = m.menu_item_id
        AND m.restaurant_id = o.restaurant_id

    WHERE o.status = 'COMPLETED'

    AND o.restaurant_id = :restaurant_id

    AND (
        o.order_date AT TIME ZONE 'Asia/Kolkata'
    )::DATE BETWEEN :start_date AND :end_date

    AND (
        CAST(:channel_id AS BIGINT) IS NULL
        OR c.channel_id = :channel_id
    )

    AND (
        CAST(:category AS TEXT) IS NULL
        OR m.category_name = :category
    )
)
"""


METRICS = """
    COUNT(DISTINCT order_id) AS total_orders,

    COALESCE(SUM(quantity), 0) AS units_sold,

    ROUND(COALESCE(SUM(gross_sales), 0), 2)
        AS gross_sales,

    ROUND(COALESCE(SUM(discounts), 0), 2)
        AS total_discounts,

    ROUND(COALESCE(SUM(net_sales), 0), 2)
        AS net_sales,

    ROUND(COALESCE(SUM(food_cost), 0), 2)
        AS total_food_cost,

    ROUND(COALESCE(SUM(commission), 0), 2)
        AS total_commission,

    ROUND(COALESCE(SUM(packaging), 0), 2)
        AS total_packaging_cost,

    ROUND(COALESCE(SUM(contribution_profit), 0), 2)
        AS contribution_profit,

    ROUND(
        SUM(contribution_profit) * 100
        / NULLIF(SUM(net_sales), 0),
        2
    ) AS contribution_margin,

    ROUND(
        SUM(net_sales)
        / NULLIF(COUNT(DISTINCT order_id), 0),
        2
    ) AS average_order_value,

    ROUND(
        SUM(food_cost) * 100
        / NULLIF(SUM(net_sales), 0),
        2
    ) AS food_cost_percentage
"""


def get_dashboard(restaurant_id, args):

    start, end = get_period(args)

    group = args.get("group", "daily")

    group_expressions = {
        "hourly": "date_trunc('hour', local_time)",
        "daily": "date_trunc('day', local_time)",
        "weekly": "date_trunc('week', local_time)",
        "monthly": "date_trunc('month', local_time)"
    }

    if group not in group_expressions:
        raise ValueError("Invalid chart granularity")

    if group == "hourly" and (end - start).days > 6:
        raise ValueError(
            "Hourly analysis supports a maximum of 7 days"
        )

    raw_channel = args.get("channel_id")

    try:
        channel_id = int(raw_channel) if raw_channel else None
    except ValueError:
        raise ValueError("Invalid sales channel")

    category = args.get("category") or None

    params = {
        "restaurant_id": restaurant_id,
        "start_date": start,
        "end_date": end,
        "channel_id": channel_id,
        "category": category
    }

    duration = (end - start).days + 1

    previous_params = {
        **params,
        "start_date": start - timedelta(days=duration),
        "end_date": start - timedelta(days=1)
    }

    # Only predefined SQL expressions are allowed.
    group_expression = group_expressions[group]

    with warehouse_engine.connect().execution_options(
        isolation_level="REPEATABLE READ"
    ) as connection:

        with connection.begin():

            freshness = fetch_rows(
                connection,
                "SELECT * FROM analytics.vw_data_freshness"
            )

            if not freshness:
                return None

            summary = fetch_rows(
                connection,
                BASE_QUERY + f"""
                SELECT {METRICS}
                FROM sales
                """,
                params
            )[0]

            previous = fetch_rows(
                connection,
                BASE_QUERY + f"""
                SELECT {METRICS}
                FROM sales
                """,
                previous_params
            )[0]

            trends = fetch_rows(
                connection,
                BASE_QUERY + f"""
                SELECT
                    {group_expression} AS bucket,

                    ROUND(SUM(net_sales), 2)
                        AS net_sales,

                    ROUND(SUM(contribution_profit), 2)
                        AS contribution_profit,

                    COUNT(DISTINCT order_id)
                        AS total_orders

                FROM sales
                GROUP BY 1
                ORDER BY 1
                """,
                params
            )

            # Keep all channels available for cross-filtering.
            channels = fetch_rows(
                connection,
                BASE_QUERY + f"""
                SELECT
                    channel_id,
                    channel_name,
                    {METRICS}

                FROM sales
                GROUP BY channel_id, channel_name
                ORDER BY net_sales DESC
                """,
                {**params, "channel_id": None}
            )

            dishes = fetch_rows(
                connection,
                BASE_QUERY + f"""
                SELECT
                    menu_item_id,
                    dish_name,
                    category_name,
                    {METRICS}

                FROM sales

                GROUP BY
                    menu_item_id,
                    dish_name,
                    category_name

                ORDER BY contribution_profit DESC
                """,
                params
            )

            channel_options = fetch_rows(
                connection,
                """
                SELECT channel_id, channel_name
                FROM core.dim_channel
                ORDER BY channel_name
                """
            )

            category_options = fetch_rows(
                connection,
                """
                SELECT DISTINCT category_name

                FROM core.dim_menu_item

                WHERE restaurant_id = :restaurant_id

                AND category_name IS NOT NULL

                ORDER BY category_name
                """,
                {"restaurant_id": restaurant_id}
            )

            heatmap = fetch_rows(
                connection,
                BASE_QUERY + """
                SELECT
                    EXTRACT(ISODOW FROM local_time)::INT
                        AS weekday,

                    EXTRACT(HOUR FROM local_time)::INT
                        AS hour,

                    COUNT(DISTINCT order_id)
                        AS total_orders

                FROM sales
                GROUP BY 1, 2
                ORDER BY 1, 2
                """,
                params
            )

    insights = []

    if previous["net_sales"] > 0:

        change = (
            (summary["net_sales"] - previous["net_sales"])
            / previous["net_sales"]
        ) * 100

        if change < -10:
            insights.append({
                "type": "warning",
                "title": "Sales have declined",
                "message": (
                    f"Net sales decreased by {abs(change):.1f}% "
                    "compared with the preceding period."
                ),
                "link": "/sales"
            })

    if (
        summary["food_cost_percentage"] is not None
        and summary["food_cost_percentage"] > 35
    ):
        insights.append({
            "type": "warning",
            "title": "Food cost requires attention",
            "message": (
                "Food cost exceeds the initial 35% review "
                "threshold. Review ingredient costs and recipes."
            ),
            "link": "/menu"
        })

    if dishes and dishes[0]["contribution_profit"] > 0:

        top = dishes[0]

        insights.append({
            "type": "positive",
            "title": "Top contribution-generating dish",
            "message": (
                f"{top['dish_name']} generated "
                f"₹{top['contribution_profit']:,.2f} "
                "in contribution profit."
            ),
            "link": "/menu"
        })

    if summary["contribution_profit"] < 0:

        insights.append({
            "type": "danger",
            "title": "Negative contribution profit",
            "message": (
                "Recorded variable costs exceed net sales "
                "for the selected filters."
            ),
            "link": "/profitability"
        })

    return {
        "period": {
            "start_date": start.isoformat(),
            "end_date": end.isoformat(),
            "previous_start_date":
                previous_params["start_date"].isoformat(),
            "previous_end_date":
                previous_params["end_date"].isoformat()
        },
        "summary": summary,
        "previous": previous,
        "trends": trends,
        "channels": channels,
        "dishes": dishes,
        "heatmap": heatmap,
        "filters": {
            "channels": channel_options,
            "categories": category_options
        },
        "insights": insights,
        "freshness": freshness[0]
    }
