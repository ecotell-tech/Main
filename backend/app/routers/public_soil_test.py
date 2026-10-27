"""
public_soil_test.py — The app's one public, token-gated data surface: lets a
farmer open their soil test report from the link sent over WhatsApp, with no
login. The token is opaque (see SoilTestService.start_share) and expires.
"""

from fastapi import APIRouter, Depends, HTTPException, status

from app.services.soil_test_service import SoilTestService, get_soil_test_service

router = APIRouter()


@router.get("/soil-test-report/{token}")
async def get_public_soil_test_report(
    token: str,
    soil_service: SoilTestService = Depends(get_soil_test_service),
):
    """Same shape SoilTestPage.jsx already passes into reportToBlobUrl(report, meta) — no auth."""
    row = await soil_service.repo.get_by_share_token(token)
    if row is None or row.status != "completed" or not row.report_json:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This link has expired or is no longer valid.")

    return {
        "report": row.report_json,
        "meta": {
            "farmer_name":   row.farmer_name,
            "farmer_mobile": row.farmer_mobile,
            "village":       row.village,
            "taluka":        row.taluka,
            "district":      row.district,
            "survey_number": row.survey_number,
            "crop":          row.crop,
            "language":      row.language,
            "area_value":    float(row.area_value) if row.area_value is not None else None,
            "area_unit":     row.area_unit,
        },
    }
