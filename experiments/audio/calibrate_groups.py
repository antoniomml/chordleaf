"""Common split key for all variants of the same work."""
from pathlib import Path


def composition(row):
    name=Path(row["signal"]).name
    if row["group"]=="external":
        return name.rsplit("_",1)[0]
    if name.isdigit():
        return "aam"+name
    return name.split("_")[1].split("-")[0]
