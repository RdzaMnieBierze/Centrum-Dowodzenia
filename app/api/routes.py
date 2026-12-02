from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import JSONResponse

from app.db.database import Database
from app.models.schemas import (
    AddExerciseSetRequest,
    CompletionRequest,
    HeightRequest,
    NewProfileRequest,
    WeightRequest,
    WorkoutSessionRequest,
)
from app.services.profile_service import ProfileService
from app.services.user_service import UserService
from app.services.workout_service import WorkoutService


router = APIRouter(prefix="/api")
database = Database()
user_service = UserService(database)
profile_service = ProfileService(database)
workout_service = WorkoutService(database)


def active_profile_id(request: Request) -> int:
    return user_service.get_active_profile(request)["id"]


def handle_value_error(error: ValueError):
    raise HTTPException(status_code=400, detail=str(error)) from error


@router.get("/status")
def status(request: Request):
    return {
        "ok": True,
        "message": "FastAPI działa",
        "time": datetime.now(timezone.utc).isoformat(),
        "client": request.client.host if request.client else None,
    }


@router.get("/bootstrap")
def bootstrap(request: Request):
    profile = user_service.get_active_profile(request)
    return {
        "profile": profile,
        "exercises": user_service.get_exercises(profile["id"]),
        "auth_mode": "development-no-login",
    }


@router.get("/profiles")
def profiles():
    return user_service.list_workout_profiles()


@router.post("/profiles/{profile_id}/select")
def select_profile(profile_id: int):
    profile = user_service.select_profile(profile_id)
    if profile is None:
        raise HTTPException(status_code=404, detail="Nie znaleziono profilu treningowego")
    response = JSONResponse({"profile": profile})
    response.set_cookie(
        user_service.ACTIVE_PROFILE_COOKIE,
        str(profile_id),
        max_age=31536000,
        httponly=True,
        samesite="lax",
    )
    return response


@router.post("/profiles", status_code=201)
def create_profile(body: NewProfileRequest):
    try:
        return user_service.create_profile(body.username)
    except ValueError as error:
        handle_value_error(error)


@router.get("/profile")
def profile(request: Request):
    selected_profile = user_service.get_active_profile(request)
    return profile_service.get_summary(selected_profile)


@router.get("/overview")
def overview(request: Request):
    selected_profile = user_service.get_active_profile(request)
    return profile_service.get_summary(selected_profile)


@router.put("/profile/weight/{measurement_date}")
def save_weight(measurement_date: str, body: WeightRequest, request: Request):
    try:
        return profile_service.save_weight(active_profile_id(request), measurement_date, body.weight_kg)
    except ValueError as error:
        handle_value_error(error)


@router.put("/profile/height")
def save_height(body: HeightRequest, request: Request):
    return profile_service.save_height(active_profile_id(request), body.height_cm)


@router.get("/calendar")
def calendar_month(year: int, month: int, request: Request):
    try:
        return workout_service.get_calendar(active_profile_id(request), year, month)
    except ValueError as error:
        handle_value_error(error)


@router.get("/workouts")
def get_workout(workout_date: str, request: Request):
    try:
        return workout_service.get_workout(active_profile_id(request), workout_date)
    except ValueError as error:
        handle_value_error(error)


@router.post("/workouts/{workout_date}/sets")
def add_set(workout_date: str, body: AddExerciseSetRequest, request: Request):
    try:
        return workout_service.add_set(active_profile_id(request), workout_date, body)
    except ValueError as error:
        handle_value_error(error)


@router.patch("/workouts/{workout_date}")
def update_workout(workout_date: str, body: CompletionRequest, request: Request):
    try:
        return workout_service.update_completion(active_profile_id(request), workout_date, body.completed)
    except ValueError as error:
        handle_value_error(error)


@router.put("/workouts/{workout_date}/session")
def save_workout_session(workout_date: str, body: WorkoutSessionRequest, request: Request):
    try:
        return workout_service.save_session(
            active_profile_id(request),
            workout_date,
            body.active_seconds,
            body.break_seconds,
        )
    except ValueError as error:
        handle_value_error(error)


@router.delete("/sets/{set_id}")
def delete_set(set_id: int, request: Request):
    if not workout_service.delete_set(active_profile_id(request), set_id):
        raise HTTPException(status_code=404, detail="Nie znaleziono serii")
    return {"ok": True}
