from pydantic import BaseModel, Field
from typing import Literal


ExerciseTrackingType = Literal['reps', 'duration', 'distance_duration', 'weighted_reps']


class NewExerciseRequest(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    tracking_type: ExerciseTrackingType


class AddExerciseSetRequest(BaseModel):
    exercise_id: str | int
    repetitions: int | None = Field(default=None, ge=0, le=10000)
    weight_kg: float | None = Field(default=None, ge=0, le=1000)
    distance_km: float | None = Field(default=None, ge=0, le=10000)
    duration_seconds: int | None = Field(default=None, ge=0, le=86400)


class CompletionRequest(BaseModel):
    completed: bool


class WorkoutSessionRequest(BaseModel):
    active_seconds: int = Field(ge=0, le=86400)
    break_seconds: int = Field(ge=0, le=86400)


class WeightRequest(BaseModel):
    weight_kg: float = Field(gt=0, le=500)


class HeightRequest(BaseModel):
    height_cm: float = Field(gt=50, le=300)


class NewProfileRequest(BaseModel):
    username: str = Field(min_length=1, max_length=50)


class LoginRequest(BaseModel):
    username: str = Field(min_length=1, max_length=100)
    password: str = Field(min_length=1, max_length=256)


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=256)
    new_password: str = Field(min_length=10, max_length=256)


NoteAccessScope = Literal['antek', 'julka', 'shared']
NoteColor = Literal['sun', 'peach', 'coral', 'rose', 'lavender', 'violet', 'sky', 'mint', 'lime', 'cream']


class NoteBoardRequest(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    access_scope: NoteAccessScope


class StickyNoteRequest(BaseModel):
    content: str = Field(min_length=1, max_length=2000)
    color: NoteColor
    due_date: str | None = Field(default=None, max_length=10)


class DashboardOrderRequest(BaseModel):
    order: list[str] = Field(min_length=1, max_length=50)
