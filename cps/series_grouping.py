# -*- coding: utf-8 -*-
# SPDX-License-Identifier: GPL-3.0-or-later
"""Pure helpers for server-side library grouping by series."""
from __future__ import annotations

from typing import Any, Iterable, Sequence, Tuple


def build_grouped_entries(
    rows: Iterable[Tuple[int, int | None, str | None]],
) -> Tuple[list[dict[str, Any]], int]:
    """Group ordered ``(book_id, series_id, series_name)`` rows by series.

    Each book is counted at most once (preserving the first occurrence in the
    caller's sort order). Books belonging to a non-empty series collapse into a
    single series entry placed where the series' highest-ranked book appears,
    carrying the exact ``book_count`` across the entire filtered result set.
    Standalone books stay at their original position.
    """
    seen_books: set[int] = set()
    series_entries: dict[int, dict[str, Any]] = {}
    entries: list[dict[str, Any]] = []

    for raw_book_id, raw_series_id, raw_series_name in rows:
        book_id = int(raw_book_id)
        if book_id in seen_books:
            continue
        seen_books.add(book_id)

        series_name = (raw_series_name or "").strip()
        if raw_series_id is not None and series_name:
            series_id = int(raw_series_id)
            existing = series_entries.get(series_id)
            if existing is None:
                entry = {
                    "kind": "series",
                    "series_id": series_id,
                    "name": series_name,
                    "book_count": 1,
                }
                series_entries[series_id] = entry
                entries.append(entry)
            else:
                existing["book_count"] += 1
        else:
            entries.append({"kind": "book", "book_id": book_id})

    return entries, len(seen_books)


def slice_grouped_entries(
    entries: Sequence[dict[str, Any]], page: int, per_page: int
) -> list[dict[str, Any]]:
    """Return the 1-indexed page slice of grouped library entries."""
    safe_page = max(1, int(page))
    safe_per_page = max(1, int(per_page))
    start = (safe_page - 1) * safe_per_page
    return list(entries[start : start + safe_per_page])
