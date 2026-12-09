# -*- coding: utf-8 -*-
# SPDX-License-Identifier: GPL-3.0-or-later
"""Unit tests for server-side library series grouping helpers."""
from pathlib import Path
import importlib.util

import pytest


def _load_module():
    path = Path(__file__).resolve().parents[2] / "cps" / "series_grouping.py"
    spec = importlib.util.spec_from_file_location("cwng_series_grouping", path)
    module = importlib.util.module_from_spec(spec)
    assert spec and spec.loader
    spec.loader.exec_module(module)
    return module


_MOD = _load_module()
build_grouped_entries = _MOD.build_grouped_entries
slice_grouped_entries = _MOD.slice_grouped_entries


@pytest.mark.unit
def test_groups_books_across_full_result_set_and_preserves_order():
    rows = [
        (10, 1, "Dune", 3.0),
        (11, None, None, None),
        (12, 2, "Foundation", 2.0),
        (13, 1, "Dune", 1.0),
        (14, None, "", None),
        (15, 1, "Dune", 2.0),
        (16, 2, "Foundation", 1.0),
    ]
    entries, total_books = build_grouped_entries(rows)

    assert total_books == 7
    assert entries == [
        {"kind": "series", "series_id": 1, "name": "Dune", "book_count": 3, "cover_book_id": 13},
        {"kind": "book", "book_id": 11},
        {"kind": "series", "series_id": 2, "name": "Foundation", "book_count": 2, "cover_book_id": 16},
        {"kind": "book", "book_id": 14},
    ]


@pytest.mark.unit
def test_prefers_numbered_volume_over_missing_series_index_for_cover():
    rows = [
        (40, 7, "Shadow Slave", None),
        (41, 7, "Shadow Slave", 10.0),
        (42, 7, "Shadow Slave", 1.0),
        (43, 7, "Shadow Slave", 2.0),
    ]
    entries, total_books = build_grouped_entries(rows)

    assert total_books == 4
    assert entries == [
        {"kind": "series", "series_id": 7, "name": "Shadow Slave", "book_count": 4, "cover_book_id": 42},
    ]


@pytest.mark.unit
def test_deduplicates_repeated_book_rows_without_inflating_counts():
    rows = [
        (20, 5, "Expanse"),
        (20, 5, "Expanse"),
        (21, 5, "Expanse"),
        (22, None, None),
        (22, None, None),
    ]
    entries, total_books = build_grouped_entries(rows)

    assert total_books == 3
    assert entries == [
        {"kind": "series", "series_id": 5, "name": "Expanse", "book_count": 2, "cover_book_id": 20},
        {"kind": "book", "book_id": 22},
    ]


@pytest.mark.unit
def test_whitespace_series_name_treated_as_standalone():
    rows = [
        (30, 9, "   ", 1.0),
        (31, None, "Orphan", None),
    ]
    entries, total_books = build_grouped_entries(rows)

    assert total_books == 2
    assert entries == [
        {"kind": "book", "book_id": 30},
        {"kind": "book", "book_id": 31},
    ]


@pytest.mark.unit
def test_single_book_series_renders_as_standalone_book():
    rows = [
        (50, 8, "Solo Series", 1.0),
        (51, 9, "Real Series", 2.0),
        (52, 9, "Real Series", 1.0),
    ]
    entries, total_books = build_grouped_entries(rows)

    assert total_books == 3
    assert entries == [
        {"kind": "book", "book_id": 50},
        {"kind": "series", "series_id": 9, "name": "Real Series", "book_count": 2, "cover_book_id": 52},
    ]


@pytest.mark.unit
def test_slice_grouped_entries_paginates_cleanly():
    entries = [{"kind": "book", "book_id": idx} for idx in range(1, 6)]

    assert slice_grouped_entries(entries, 1, 2) == entries[0:2]
    assert slice_grouped_entries(entries, 2, 2) == entries[2:4]
    assert slice_grouped_entries(entries, 3, 2) == entries[4:5]
    assert slice_grouped_entries(entries, 4, 2) == []
