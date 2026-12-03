DASHBOARD_APPS = (
    {
        'id': 'workouts',
        'name': 'Rusz się',
        'description': 'Treningi, serie, kalendarz i progres.',
        'icon': 'dumbbell',
        'status': 'Otwórz aplikację',
        'enabled': True,
        'color': 'mint',
    },
    {
        'id': 'notes',
        'name': 'Karteczki',
        'description': 'Tablice i kolorowe notatki dla Was.',
        'icon': 'sticky-note',
        'status': 'Otwórz aplikację',
        'enabled': True,
        'color': 'amber',
    },
    {
        'id': 'pantry',
        'name': 'Spiżarnia',
        'description': 'Zakupy i aktualny stan produktów w domu.',
        'icon': 'fridge',
        'status': 'Wkrótce',
        'enabled': False,
        'color': 'orange',
    },
    {
        'id': 'finances',
        'name': 'Rachunki i wydatki',
        'description': 'Rachunki, subskrypcje i codzienne wydatki.',
        'icon': 'receipt',
        'status': 'Wkrótce',
        'enabled': False,
        'color': 'violet',
    },
    {
        'id': 'cat_things',
        'name': 'Kitku',
        'description': 'Wizyty u weterynarza i opieka nad kotem.',
        'icon': 'cat',
        'status': 'Wkrótce',
        'enabled': False,
        'color': 'pink',
    },
    {
        'id': 'car_care',
        'name': 'Kontrola techniczna',
        'description': 'Auta, tankowania, przeglądy i koszty.',
        'icon': 'wrench',
        'status': 'Wkrótce',
        'enabled': False,
        'color': 'blue',
    },
)

DASHBOARD_APP_IDS = tuple(app['id'] for app in DASHBOARD_APPS)
DASHBOARD_DEFAULT_ORDER = list(DASHBOARD_APP_IDS)
