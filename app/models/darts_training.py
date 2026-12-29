from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.models.darts import Dart


TrainingDrillId = Literal["twenty", "clock", "scoring", "doubles", "checkouts"]


class DartsTrainingInput(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class DartsTrainingThrow(DartsTrainingInput):
    round: int = Field(ge=0, le=20)
    dart: Dart


TrainingThrows = list[DartsTrainingThrow]


class DartsTrainingSessionWrite(DartsTrainingInput):
    revision: int = Field(ge=0)
    drill_id: TrainingDrillId
    throws: TrainingThrows = Field(max_length=300)
    completed: bool = False

    @model_validator(mode="after")
    def check_completed_session(self):
        if self.completed and not self.throws:
            raise ValueError("Zapisz przynajmniej jeden rzut przed zakończeniem treningu")
        return self


class DartsTrainingSession(BaseModel):
    id: str
    revision: int
    profile_id: str
    drill_id: TrainingDrillId
    throws: TrainingThrows
    created_at: str
    updated_at: str
    completed_at: str | None
