from pydantic import BaseModel, Field


class AddExerciseSetRequest(BaseModel):
    exercise_id: int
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
