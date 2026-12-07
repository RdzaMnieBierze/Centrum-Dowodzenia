DEFAULT_EXERCISES = (
    ("Podciąganie", "reps", 1),
    ("Pompki", "reps", 2),
    ("Przysiady", "reps", 3),
    ("Wykroki", "reps", 4),
    ("Brzuszki", "reps", 5),
    ("Burpees", "reps", 6),
    ("Plank", "duration", 7),
    ("Wall sit", "duration", 8),
    ("Dead hang", "duration", 9),
    ("Bieganie", "distance_duration", 10),
    ("Jazda na rowerze", "distance_duration", 11),
    ("Wyciskanie sztangi", "weighted_reps", 12),
    ("Przysiad ze sztangą", "weighted_reps", 13),
    ("Martwy ciąg", "weighted_reps", 14),
    ("Wiosłowanie hantlem", "weighted_reps", 15),
)

TRACKING_TYPES = frozenset({"reps", "duration", "distance_duration", "weighted_reps"})
