from datetime import date

from app.services.weather_service import aggregate_rainfall_by_year


def test_aggregate_rainfall_by_year_computes_totals_monthly_and_ytd_baseline():
    daily = {
        "2024-01-10": 20.0,
        "2024-02-15": 30.0,
        "2024-11-05": 50.0,  # total 2024 = 100, YTD hasta 15/03 = 50
        "2025-01-12": 10.0,
        "2025-03-01": 40.0,
        "2025-10-20": 150.0,  # total 2025 = 200, YTD hasta 15/03 = 50
        "2026-01-20": 25.0,
        "2026-02-18": 50.0,  # parcial 2026 (hasta 15/03) = 75 -> +50% sobre media YTD (50)
        "2026-03-20": 99.0,  # futura respecto a ref_today -> debe ignorarse
    }
    res = aggregate_rainfall_by_year(daily, today=date(2026, 3, 15))

    assert res["available_years"] == [2026, 2025, 2024]
    # Media anual calculada solo con años completos (100 y 200 -> 150)
    assert res["average_annual_mm"] == 150.0

    y2026 = next(y for y in res["years"] if y["year"] == 2026)
    assert y2026["is_partial"] is True
    assert y2026["total_mm"] == 75.0
    assert y2026["rainy_days"] == 2
    assert y2026["heavy_rain_days"] == 2
    assert y2026["max_day_mm"] == 50.0
    assert y2026["max_day_date"] == "2026-02-18"
    assert y2026["diff_vs_avg_pct"] == 50.0
    assert y2026["monthly"][0]["mm"] == 25.0
    assert y2026["monthly"][1]["mm"] == 50.0
    assert y2026["monthly"][2]["mm"] == 0.0

    y2025 = next(y for y in res["years"] if y["year"] == 2025)
    assert y2025["is_partial"] is False
    assert y2025["total_mm"] == 200.0
    assert y2025["max_day_date"] == "2025-10-20"
    assert y2025["diff_vs_avg_pct"] == 33.3

    # Media mensual de enero: (20 + 10) / 2 = 15.0
    assert res["monthly_average"][0]["avg_mm"] == 15.0


def test_aggregate_rainfall_handles_empty_input():
    res = aggregate_rainfall_by_year({}, today=date(2026, 12, 25))
    assert res["available_years"] == []
    assert res["average_annual_mm"] == 0.0
    assert len(res["monthly_average"]) == 12
