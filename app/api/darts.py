from collections.abc import Callable
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, Query, Response

from app.models.darts import DartsGuestRequest, DartsMatchWrite
from app.models.darts_training import DartsTrainingSessionWrite
from app.services.darts_service import (
    DartsMatchChanged, DartsMatchNotFound, DartsService,
    DartsTrainingSessionChanged, DartsTrainingSessionNotFound,
)
from app.services.darts_statistics import darts_statistics


MatchId = Annotated[str, Path(pattern=r"^[a-f0-9]{32}$")]
TrainingSessionId = Annotated[str, Path(pattern=r"^[a-f0-9]{32}$")]


def darts_router(service: DartsService, active_profile_id: Callable):
    router = APIRouter(tags=["darts"])

    @router.get("/darts/players")
    def players(profile_id: str | int = Depends(active_profile_id)):
        return service.list_players()

    @router.post("/darts/guests", status_code=201)
    def add_guest(body: DartsGuestRequest, profile_id: str | int = Depends(active_profile_id)):
        try:
            return service.add_guest(body.name)
        except ValueError as error:
            raise HTTPException(status_code=400, detail=str(error)) from error

    @router.get("/darts/matches")
    def matches(profile_id: str | int = Depends(active_profile_id)):
        return [
            {
                **match.model_dump(exclude={"game", "viewer_ids", "leg_finished_at"}),
                "players": match.game.players,
                "rules": match.game.rules,
                "current_leg": len(match.game.legs),
            }
            for match in service.list_matches(str(profile_id))
        ]

    @router.get("/darts/matches/{match_id}")
    def match(match_id: MatchId, profile_id: str | int = Depends(active_profile_id)):
        try:
            return service.get_match(str(profile_id), match_id).model_dump(exclude={"viewer_ids"})
        except DartsMatchNotFound as error:
            raise HTTPException(status_code=404, detail="Nie znaleziono meczu") from error

    @router.put("/darts/matches/{match_id}")
    def save_match(match_id: MatchId, body: DartsMatchWrite, profile_id: str | int = Depends(active_profile_id)):
        try:
            return service.save_match(str(profile_id), match_id, body).model_dump(exclude={"viewer_ids"})
        except DartsMatchNotFound as error:
            raise HTTPException(status_code=404, detail="Nie znaleziono meczu") from error
        except DartsMatchChanged as error:
            raise HTTPException(status_code=409, detail="W międzyczasie zapisano inną wersję meczu. Wczytaj aktualny wynik.") from error
        except ValueError as error:
            raise HTTPException(status_code=400, detail=str(error)) from error

    @router.delete("/darts/matches/{match_id}", status_code=204)
    def delete_match(match_id: MatchId, revision: Annotated[int, Query(ge=1)], profile_id: str | int = Depends(active_profile_id)):
        try:
            service.delete_match(str(profile_id), match_id, revision)
        except DartsMatchNotFound as error:
            raise HTTPException(status_code=404, detail="Nie znaleziono meczu") from error
        except DartsMatchChanged as error:
            raise HTTPException(status_code=409, detail="Zmieniono wynik meczu. Odśwież listę i sprawdź wynik przed usunięciem.") from error
        return Response(status_code=204)


    @router.get("/darts/training/sessions")
    def training_sessions(profile_id: str | int = Depends(active_profile_id)):
        return [
            session.model_dump(exclude={"profile_id"})
            for session in service.list_training_sessions(str(profile_id))
        ]

    @router.put("/darts/training/sessions/{session_id}")
    def save_training_session(
        session_id: TrainingSessionId,
        body: DartsTrainingSessionWrite,
        profile_id: str | int = Depends(active_profile_id),
    ):
        try:
            return service.save_training_session(str(profile_id), session_id, body).model_dump(exclude={"profile_id"})
        except DartsTrainingSessionNotFound as error:
            raise HTTPException(status_code=404, detail="Nie znaleziono sesji treningowej") from error
        except DartsTrainingSessionChanged as error:
            raise HTTPException(status_code=409, detail="Sesja zmieniła się na innym urządzeniu. Odśwież trening.") from error
        except ValueError as error:
            raise HTTPException(status_code=400, detail=str(error)) from error

    @router.get("/profile/darts")
    def profile_statistics(profile_id: str | int = Depends(active_profile_id)):
        return darts_statistics(f"profile:{profile_id}", service.list_matches(str(profile_id)))

    return router
