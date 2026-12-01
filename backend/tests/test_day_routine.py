"""The routine of a working day in the profile (issue 15, part 4), against a real PostgreSQL."""

from .conftest import Api

ROUTINE = {
    "wake_up": "07:00",
    "breakfast": "07:30",
    "lunch": "13:30",
    "snack": None,
    "dinner": "20:30",
    "bed": "23:30",
}


async def test_a_new_profile_has_no_routine(api: Api) -> None:
    routine = (await api.ada.get("/api/profile")).json()["day_routine"]
    assert routine == dict.fromkeys(ROUTINE)


async def test_the_profile_keeps_the_hours_of_a_working_day(api: Api) -> None:
    profile = (await api.ada.get("/api/profile")).json()
    saved = await api.ada.put("/api/profile", json={**profile, "day_routine": ROUTINE})
    assert saved.status_code == 200, saved.text
    stored = (await api.ada.get("/api/profile")).json()["day_routine"]
    assert stored == {
        key: None if value is None else f"{value}:00" for key, value in ROUTINE.items()
    }
    # Saving the rest of the profile with it keeps it; bob's stays empty.
    renamed = {**(await api.ada.get("/api/profile")).json(), "display_name": "Ada"}
    await api.ada.put("/api/profile", json=renamed)
    assert (await api.ada.get("/api/profile")).json()["day_routine"]["lunch"] == "13:30:00"
    assert (await api.bob.get("/api/profile")).json()["day_routine"]["lunch"] is None


async def test_a_routine_hour_must_be_an_hour(api: Api) -> None:
    refused = await api.ada.put("/api/profile", json={"day_routine": {"lunch": "25:00"}})
    assert refused.status_code == 422
    unknown = await api.ada.put("/api/profile", json={"day_routine": {"siesta": "15:00"}})
    assert unknown.status_code == 422


async def test_the_routine_travels_in_the_backup(api: Api) -> None:
    profile = (await api.ada.get("/api/profile")).json()
    await api.ada.put("/api/profile", json={**profile, "day_routine": ROUTINE})
    exported = (await api.ada.get("/api/export")).json()
    assert exported["profile"]["day_routine"]["dinner"] == "20:30:00"
    assert (await api.bob.post("/api/import", json=exported)).status_code == 200
    assert (await api.bob.get("/api/profile")).json()["day_routine"]["dinner"] == "20:30:00"
