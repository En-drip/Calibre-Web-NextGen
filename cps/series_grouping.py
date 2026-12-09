# -*- coding: utf-8 -*-
# SPDX-License-Identifier: GPL-3.0-or-later
"""Pure helpers for server-side library grouping by series."""
from __future__ import annotations

from typing import Any, Iterable, Sequence, Tuple


def _cover_rank(series_index: float | None, book_id: int) -> Tuple[int, float, int]:
    """Order key picking the lowest series_index (Book 1) with None last."""
    if series_index is None:
        return (1, float("inf"), book_id)
    try:
        numeric = float(series_index)
    except (TypeError, ValueError):
        return (1, float("inf"), book_id)
    return (0, numeric, book_id)


def build_grouped_entries(
    rows: Iterable[Tuple[Any, ...]],
) -> Tuple[list[dict[str, Any]], int]:
    """Group ordered ``(book_id, series_id, series_name[, series_index])`` rows.

    Each book is counted at most once (preserving the first occurrence in the
    caller's sort order). Books belonging to a non-empty series collapse into a
    single series entry placed where the series' highest-ranked book appears,
    carrying the exact ``book_count`` across the entire filtered result set and
    ``cover_book_id`` pointing to the lowest ``series_index`` volume (Book 1).
    Standalone books stay at their original position.
    """
    seen_books: set[int] = set()
    series_entries: dict[int, dict[str, Any]] = {}
    series_best_rank: dict[int, Tuple[int, float, int]] = {}
    entries: list[dict[str, Any]] = []

    for row in rows:
        raw_book_id, raw_series_id, raw_series_name = row[0], row[1], row[2]
        raw_series_index = row[3] if len(row) > 3 else None

        book_id = int(raw_book_id)
        if book_id in seen_books:
            continue
        seen_books.add(book_id)

        series_name = (raw_series_name or "").strip()
        if raw_series_id is not None and series_name:
            series_id = int(raw_series_id)
            rank = _cover_rank(raw_series_index, book_id)
            existing = series_entries.get(series_id)
            if existing is None:
                entry = {
                    "kind": "series",
                    "series_id": series_id,
                    "name": series_name,
                    "book_count": 1,
                    "cover_book_id": book_id,
                }
                series_entries[series_id] = entry
                series_best_rank[series_id] = rank
                entries.append(entry)
            else:
                existing["book_count"] += 1
                if rank < series_best_rank[series_id]:
                    series_best_rank[series_id] = rank
                    existing["cover_book_id"] = book_id
        else:
            entries.append({"kind": "book", "book_id": book_id})

    resolved = [
        {"kind": "book", "book_id": entry["cover_book_id"]}
        if entry["kind"] == "series" and entry["book_count"] < 2
        else entry
        for entry in entries
    ]
    return resolved, len(seen_books)


def slice_grouped_entries(
    entries: Sequence[dict[str, Any]], page: int, per_page: int
) -> list[dict[str, Any]]:
    """Return the 1-indexed page slice of grouped library entries."""
    safe_page = max(1, int(page))
    safe_per_page = max(1, int(per_page))
    start = (safe_page - 1) * safe_per_page
    return list(entries[start : start + safe_per_page])
