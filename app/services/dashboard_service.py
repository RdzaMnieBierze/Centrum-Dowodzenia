import json

from app.db.database import Database
from app.models.dashboard_catalog import (
    DASHBOARD_APP_IDS,
    DASHBOARD_APPS,
    DASHBOARD_DEFAULT_ORDER,
)


class DashboardService:
    DEVELOPMENT_ACCOUNT_KEY = 'development'

    def __init__(self, database: Database):
        self.database = database

    def get_preferences(self):
        with self.database.connection() as db:
            row = db.execute(
                "SELECT app_order FROM dashboard_preferences WHERE account_key = ?",
                (self.DEVELOPMENT_ACCOUNT_KEY,),
            ).fetchone()
            stored_order = self._decode_order(row['app_order']) if row else None
            order = self._normalize_order(stored_order or DASHBOARD_DEFAULT_ORDER)
            if row is None or stored_order != order:
                self._save_order(db, order)
        return self._response(order)

    def save_order(self, order: list[str]):
        normalized = self._normalize_order(order)
        with self.database.connection() as db:
            self._save_order(db, normalized)
        return self._response(normalized)

    @staticmethod
    def _decode_order(value: str):
        try:
            decoded = json.loads(value)
        except (TypeError, json.JSONDecodeError):
            return None
        return decoded if isinstance(decoded, list) and all(isinstance(item, str) for item in decoded) else None

    @staticmethod
    def _normalize_order(order: list[str]):
        unknown = [app_id for app_id in order if app_id not in DASHBOARD_APP_IDS]
        if unknown:
            raise ValueError(f'Nieznane aplikacje w kolejności: {", ".join(unknown)}')
        if len(order) != len(set(order)):
            raise ValueError('Kolejność nie może zawierać duplikatów')
        return order + [app_id for app_id in DASHBOARD_APP_IDS if app_id not in order]

    def _save_order(self, db, order: list[str]):
        db.execute(
            """
            INSERT INTO dashboard_preferences (account_key, app_order)
            VALUES (?, ?)
            ON CONFLICT(account_key) DO UPDATE SET app_order = excluded.app_order
            """,
            (self.DEVELOPMENT_ACCOUNT_KEY, json.dumps(order)),
        )

    @staticmethod
    def _response(order: list[str]):
        apps_by_id = {app['id']: app for app in DASHBOARD_APPS}
        return {
            'apps': [apps_by_id[app_id] for app_id in order],
            'order': order,
            'default_order': DASHBOARD_DEFAULT_ORDER,
        }
