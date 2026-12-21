from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import JSONResponse

from app.api.darts import darts_router
from app.config import settings
from app.db.database import Database
from app.firebase import FirebaseContext
from app.models.schemas import (
    AddExerciseSetRequest,
    ChangePasswordRequest,
    CompletionRequest,
    DashboardOrderRequest,
    HeightRequest,
    LoginRequest,
    NewExerciseRequest,
    NewProfileRequest,
    NoteBoardRequest,
    StickyNoteRequest,
    WeightRequest,
    WorkoutSessionRequest,
)
from app.services.profile_service import ProfileService
from app.services.notes_service import NotesService
from app.services.dashboard_service import DashboardService
from app.services.darts_service import DartsService, list_darts_profiles
from app.services.darts_storage import FirestoreDartsStorage, SQLiteDartsStorage
from app.services.auth_service import AuthService
from app.services.statistics_service import ExerciseStatsService
from app.services.user_service import UserService
from app.services.workout_service import WorkoutService
from app.services.firestore_services import (
    FirestoreDashboardService,
    FirestoreExerciseStatsService,
    FirestoreNotesService,
    FirestoreProfileService,
    FirestoreUserService,
    FirestoreWorkoutService,
)
from app.services.firebase_auth_service import FirebaseAuthService


router = APIRouter(prefix="/api")
is_firestore = settings.storage_backend == "firestore"
if is_firestore:
    firebase_context = FirebaseContext()
    user_service = FirestoreUserService(firebase_context)
    profile_service = FirestoreProfileService(firebase_context)
    workout_service = FirestoreWorkoutService(firebase_context, user_service)
    notes_service = FirestoreNotesService(firebase_context, user_service)
    dashboard_service = FirestoreDashboardService(firebase_context)
    statistics_service = FirestoreExerciseStatsService(firebase_context, user_service)
    auth_service = FirebaseAuthService(firebase_context)
    darts_storage = FirestoreDartsStorage(firebase_context)
else:
    database = Database()
    user_service = UserService(database)
    profile_service = ProfileService(database)
    workout_service = WorkoutService(database)
    notes_service = NotesService(database)
    dashboard_service = DashboardService(database)
    statistics_service = ExerciseStatsService(database)
    auth_service = AuthService(database)
    darts_storage = SQLiteDartsStorage(database)


def authenticated_session(request: Request):
    if not settings.auth_enabled:
        return None
    session = auth_service.get_session(request) if is_firestore else auth_service.get_session(request.cookies.get(settings.session_cookie_name))
    if session is None:
        raise HTTPException(status_code=401, detail="Zaloguj się, aby korzystać z aplikacji")
    return session


def active_profile_id(request: Request) -> str | int:
    session = authenticated_session(request)
    if session is not None:
        return session["profile_id"]
    return user_service.get_active_profile(request)["id"]


def active_profile(request: Request):
    profile = user_service.get_workout_profile(active_profile_id(request))
    if profile is None:
        raise HTTPException(status_code=401, detail="Nie znaleziono profilu przypisanego do konta")
    return profile


def handle_value_error(error: ValueError):
    raise HTTPException(status_code=400, detail=str(error)) from error


router.include_router(darts_router(
    DartsService(darts_storage, lambda: list_darts_profiles(user_service, firebase_context if is_firestore else None)),
    active_profile_id,
))


@router.get("/status")
def status(request: Request):
    return {
        "ok": True,
        "message": "FastAPI działa",
        "time": datetime.now(timezone.utc).isoformat(),
        "client": request.client.host if request.client else None,
    }


@router.get("/auth/session")
def auth_session(request: Request):
    if not settings.auth_enabled:
        return {
            "auth_enabled": False,
            "authenticated": False,
            "auth_mode": "development-no-login",
        }
    session = auth_service.get_session(request) if is_firestore else auth_service.get_session(request.cookies.get(settings.session_cookie_name))
    return {
        "auth_enabled": True,
        "authenticated": session is not None,
        "auth_mode": "firebase" if is_firestore else "session",
        "profile": session["profile"] if session else None,
        "expires_at": session["expires_at"] if session else None,
    }


@router.post("/auth/login")
def login(body: LoginRequest):
    if not settings.auth_enabled:
        raise HTTPException(status_code=409, detail="Logowanie jest wyłączone w trybie developerskim")
    if is_firestore:
        raise HTTPException(status_code=409, detail="Logowanie odbywa się przez Firebase Authentication")
    session = auth_service.authenticate(body.username, body.password)
    if session is None:
        raise HTTPException(status_code=401, detail="Nieprawidłowa nazwa konta albo hasło")

    response = JSONResponse(
        {
            "auth_enabled": True,
            "authenticated": True,
            "auth_mode": "session",
            "profile": session["profile"],
            "expires_at": session["expires_at"],
        }
    )
    response.set_cookie(
        settings.session_cookie_name,
        session["token"],
        max_age=settings.session_ttl_seconds,
        httponly=True,
        secure=settings.session_cookie_secure,
        samesite=settings.session_cookie_samesite,
        path="/",
    )
    return response


@router.post("/auth/logout")
def logout(request: Request):
    if is_firestore:
        return JSONResponse({"authenticated": False})
    auth_service.revoke_session(request.cookies.get(settings.session_cookie_name))
    response = JSONResponse({"authenticated": False})
    response.delete_cookie(settings.session_cookie_name, path="/")
    return response


@router.post("/auth/change-password")
def change_password(body: ChangePasswordRequest, request: Request):
    if not settings.auth_enabled:
        raise HTTPException(status_code=409, detail="Logowanie jest wyłączone w trybie developerskim")
    if is_firestore:
        raise HTTPException(status_code=409, detail="Hasło Firebase zmienia frontend przez Firebase Authentication")
    raw_token = request.cookies.get(settings.session_cookie_name)
    if auth_service.get_session(raw_token) is None:
        raise HTTPException(status_code=401, detail="Sesja wygasła. Zaloguj się ponownie")
    try:
        session = auth_service.change_password(raw_token, body.current_password, body.new_password)
    except ValueError as error:
        handle_value_error(error)

    response = JSONResponse(
        {
            "auth_enabled": True,
            "authenticated": True,
            "auth_mode": "session",
            "profile": session["profile"],
            "expires_at": session["expires_at"],
        }
    )
    response.set_cookie(
        settings.session_cookie_name,
        session["token"],
        max_age=settings.session_ttl_seconds,
        httponly=True,
        secure=settings.session_cookie_secure,
        samesite=settings.session_cookie_samesite,
        path="/",
    )
    return response


@router.get("/bootstrap")
def bootstrap(request: Request):
    profile = active_profile(request)
    return {
        "profile": profile,
        "exercises": user_service.get_exercises(profile["id"]),
        "auth_mode": "session" if settings.auth_enabled else "development-no-login",
    }


@router.post("/exercises", status_code=201)
def create_exercise(body: NewExerciseRequest, request: Request):
    try:
        return user_service.create_exercise(active_profile_id(request), body.name, body.tracking_type)
    except ValueError as error:
        handle_value_error(error)


@router.get("/profiles")
def profiles(request: Request):
    if settings.auth_enabled:
        return [active_profile(request)]
    return user_service.list_workout_profiles()


@router.get("/dashboard/preferences")
def dashboard_preferences(request: Request):
    session = authenticated_session(request)
    if is_firestore:
        return dashboard_service.get_preferences(session["uid"], session["profile_id"])
    return dashboard_service.get_preferences()


@router.put("/dashboard/preferences/order")
def save_dashboard_order(body: DashboardOrderRequest, request: Request):
    try:
        session = authenticated_session(request)
        if is_firestore:
            return dashboard_service.save_order(body.order, session["uid"], session["profile_id"])
        return dashboard_service.save_order(body.order)
    except ValueError as error:
        handle_value_error(error)


@router.post("/profiles/{profile_id}/select")
def select_profile(profile_id: int, request: Request):
    if settings.auth_enabled and profile_id != active_profile_id(request):
        raise HTTPException(status_code=403, detail="Konto może korzystać tylko z przypisanego profilu")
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
    if settings.auth_enabled:
        raise HTTPException(status_code=403, detail="Profile może tworzyć tylko administrator")
    try:
        return user_service.create_profile(body.username)
    except ValueError as error:
        handle_value_error(error)


@router.get("/notes")
def notes(request: Request):
    try:
        return notes_service.get_overview(active_profile_id(request))
    except ValueError as error:
        handle_value_error(error)


@router.post("/notes/boards", status_code=201)
def create_note_board(body: NoteBoardRequest, request: Request):
    try:
        return notes_service.create_board(active_profile_id(request), body)
    except ValueError as error:
        handle_value_error(error)


@router.patch("/notes/boards/{board_id}")
def update_note_board(board_id: str, body: NoteBoardRequest, request: Request):
    try:
        return notes_service.update_board(active_profile_id(request), board_id, body)
    except ValueError as error:
        handle_value_error(error)


@router.delete("/notes/boards/{board_id}")
def delete_note_board(board_id: str, request: Request):
    try:
        if not notes_service.delete_board(active_profile_id(request), board_id):
            raise HTTPException(status_code=404, detail="Nie znaleziono tablicy")
        return {"ok": True}
    except ValueError as error:
        handle_value_error(error)


@router.post("/notes/boards/{board_id}/notes", status_code=201)
def create_sticky_note(board_id: str, body: StickyNoteRequest, request: Request):
    try:
        return notes_service.create_note(active_profile_id(request), board_id, body)
    except ValueError as error:
        handle_value_error(error)


@router.patch("/notes/{note_id}")
def update_sticky_note(note_id: str, body: StickyNoteRequest, request: Request):
    try:
        return notes_service.update_note(active_profile_id(request), note_id, body)
    except ValueError as error:
        handle_value_error(error)


@router.delete("/notes/{note_id}")
def delete_sticky_note(note_id: str, request: Request):
    try:
        if not notes_service.delete_note(active_profile_id(request), note_id):
            raise HTTPException(status_code=404, detail="Nie znaleziono karteczki")
        return {"ok": True}
    except ValueError as error:
        handle_value_error(error)


@router.get("/profile")
def profile(request: Request):
    selected_profile = active_profile(request)
    return profile_service.get_summary(selected_profile)


@router.get("/overview")
def overview(request: Request):
    selected_profile = active_profile(request)
    return profile_service.get_summary(selected_profile)


@router.put("/profile/weight/{measurement_date}")
def save_weight(measurement_date: str, body: WeightRequest, request: Request):
    try:
        return profile_service.save_weight(active_profile_id(request), measurement_date, body.weight_kg)
    except ValueError as error:
        handle_value_error(error)


@router.delete("/profile/weight/{measurement_date}")
def delete_weight(measurement_date: str, request: Request):
    try:
        if not profile_service.delete_weight(active_profile_id(request), measurement_date):
            raise HTTPException(status_code=404, detail="Nie znaleziono pomiaru wagi")
        return {"ok": True}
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


@router.delete("/workouts/{workout_date}")
def delete_workout(workout_date: str, request: Request):
    try:
        if not workout_service.delete_workout(active_profile_id(request), workout_date):
            raise HTTPException(status_code=404, detail="Nie znaleziono treningu dla tego dnia")
        return {"ok": True}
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
def delete_set(set_id: str, request: Request):
    if not workout_service.delete_set(active_profile_id(request), set_id):
        raise HTTPException(status_code=404, detail="Nie znaleziono serii")
    return {"ok": True}


@router.get("/stats/exercises/{exercise_id}")
def exercise_stats(
    exercise_id: str,
    request: Request,
    from_date: str | None = None,
    to_date: str | None = None,
):
    try:
        return statistics_service.get_exercise_stats(
            active_profile_id(request),
            exercise_id,
            from_date,
            to_date,
        )
    except ValueError as error:
        handle_value_error(error)
