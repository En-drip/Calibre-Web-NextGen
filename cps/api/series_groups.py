# -*- coding: utf-8 -*-
# SPDX-License-Identifier: GPL-3.0-or-later
"""Server-side series-grouped library endpoints for /api/v1."""
from sqlalchemy import and_, func, or_
from sqlalchemy.orm import selectinload

from flask import jsonify, request

from . import api_v1
from .books import (
    BookExportRequestError,
    _build_read_filter,
    _catalog_visibility,
    _export_ids_filter,
    _hidden_book_ids,
    _join_sort,
    _real_user_id,
    _rows_to_items,
    _sort_context,
    _top_rated_filter,
    _with_sort,
)
from .. import calibre_db, config, constants, db, ub, user_library
from ..cw_login import current_user
from ..series_grouping import build_grouped_entries, slice_grouped_entries
from ..usermanagement import login_required_if_no_ano

_MY_FILTERS = frozenset({
    "all", "read", "unread", "in_progress", "did_not_finish",
    "on_hold", "favorites", "rated", "archived",
})
_GLOBAL_FILTERS = frozenset({"all", "not_in_my_library"})


def _parse_bool(raw):
    return (raw or "").strip().lower() in ("1", "true", "yes", "on")


def _require_global_browse():
    if (not current_user.is_authenticated or current_user.is_anonymous
            or not current_user.role_browse_global()):
        return jsonify({
            "error": {
                "code": "forbidden",
                "message": "Global library access required",
            }
        }), 403
    return None


def _build_scope_query(*, scope, search=None, filter_val="all",
                       show_hidden=False, series_id=None):
    """Build an unpaged SQLAlchemy query without eager loader options.

    Keeping loader options off this query allows callers to run a lightweight
    scalar scan (``Books.id, Series.id, Series.name``) across the full filtered
    library before hydrating only the requested page or expanded series.
    """
    term = (search or "").strip()
    filter_name = (filter_val or "all").strip() or "all"
    series_join = (
        db.books_series_link,
        db.Books.id == db.books_series_link.c.book,
        db.Series,
    )

    if scope == "global":
        if filter_name not in _GLOBAL_FILTERS:
            raise BookExportRequestError(
                "invalid_filter",
                "filter must be 'all' or 'not_in_my_library'",
                400,
            )
        query = calibre_db.generate_linked_query(config.config_read_column, db.Books)
        query = query.outerjoin(
            db.books_series_link, db.Books.id == db.books_series_link.c.book
        )
        query = query.outerjoin(db.Series, db.books_series_link.c.series == db.Series.id)
        query = query.filter(calibre_db.common_filters(allow_show_global=True))
        if filter_name == "not_in_my_library":
            query = query.filter(
                user_library.global_missing_filter(current_user, cdb=calibre_db)
            )
        if term:
            like = "%" + term + "%"
            query = query.filter(or_(
                func.lower(db.Books.title).ilike(func.lower(like)),
                db.Books.authors.any(func.lower(db.Authors.name).ilike(func.lower(like))),
                db.Books.series.any(func.lower(db.Series.name).ilike(func.lower(like))),
            ))
        if series_id is not None:
            query = query.filter(db.Books.series.any(db.Series.id == series_id))
        return query, filter_name

    if filter_name not in _MY_FILTERS:
        raise BookExportRequestError(
            "invalid_filter", "Unsupported book-list filter", 400
        )

    if term:
        query = calibre_db.search_query(
            term, config, *series_join, allow_show_hidden=show_hidden, eager_data=False
        )
    else:
        query = calibre_db.generate_linked_query(config.config_read_column, db.Books)
        query = query.outerjoin(
            db.books_series_link, db.Books.id == db.books_series_link.c.book
        )
        query = query.outerjoin(db.Series, db.books_series_link.c.series == db.Series.id)
        query = query.filter(_catalog_visibility(
            show_hidden, allow_archived=(filter_name == "archived")
        ))

    if filter_name == "archived":
        archived = (
            ub.session.query(ub.ArchivedBook.book_id)
            .filter(
                ub.ArchivedBook.user_id == int(current_user.id),
                ub.ArchivedBook.is_archived.is_(True),
            )
            .all()
        )
        query = query.filter(_export_ids_filter([row[0] for row in archived]))
    elif filter_name == "favorites":
        favorites = (
            ub.session.query(ub.FavoriteBook.book_id)
            .filter(ub.FavoriteBook.user_id == int(current_user.id))
            .all()
        )
        query = query.filter(_export_ids_filter([row[0] for row in favorites]))
    elif filter_name == "rated":
        query = query.filter(_top_rated_filter())
    elif filter_name in ("read", "unread", "in_progress", "did_not_finish", "on_hold"):
        query = query.filter(_build_read_filter(filter_name))

    if series_id is not None:
        query = query.filter(db.Books.series.any(db.Series.id == series_id))

    return query, filter_name


def _hydrate_books(book_ids, *, scope, hidden_ids=None):
    """Hydrate an ordered list of book IDs into serialized API book items."""
    if not book_ids:
        return []
    unique_ids = list(dict.fromkeys(int(book_id) for book_id in book_ids))
    query = calibre_db.generate_linked_query(config.config_read_column, db.Books)
    query = query.filter(db.Books.id.in_(unique_ids)).options(
        selectinload(db.Books.authors),
        selectinload(db.Books.series),
        selectinload(db.Books.tags),
        selectinload(db.Books.ratings),
        selectinload(db.Books.data),
    )
    rows = query.all()
    by_id = {int(getattr(entry, "Books", entry).id): entry for entry in rows}
    ordered_rows = [by_id[book_id] for book_id in unique_ids if book_id in by_id]
    if not ordered_rows:
        return []
    ordered_rows = calibre_db.order_authors(ordered_rows, list_return=True, combined=True)
    items = _rows_to_items(ordered_rows, hidden_ids or set())

    if scope == "global":
        personal_library_mode = (
            user_library.mode_for_user(current_user)
            == constants.LIBRARY_MODE_PERSONAL
        )
        member_ids = set()
        if personal_library_mode:
            hydrated_ids = [item["id"] for item in items]
            member_ids = {
                int(row[0])
                for row in (
                    ub.session.query(ub.UserLibraryBook.book_id)
                    .filter(
                        ub.UserLibraryBook.user_id == int(current_user.id),
                        ub.UserLibraryBook.book_id.in_(hydrated_ids),
                    )
                    .all()
                )
            }
        for item in items:
            item["in_my_library"] = (
                not personal_library_mode or item["id"] in member_ids
            )
    return items


@api_v1.route("/library/grouped")
@login_required_if_no_ano
def list_grouped_library():
    """Return paginated series groups and standalone books across the full library."""
    scope = (request.args.get("scope") or "my").strip().lower()
    if scope not in ("my", "global"):
        return jsonify({
            "error": {
                "code": "invalid_scope",
                "message": "scope must be 'my' or 'global'",
            }
        }), 400
    if scope == "global":
        denied = _require_global_browse()
        if denied is not None:
            return denied

    page = max(1, request.args.get("page", 1, type=int))
    per_page = max(1, min(200, request.args.get(
        "per_page", config.config_books_per_page, type=int
    )))
    sort_context = _sort_context(request.args.get("sort", "new"))
    order = sort_context["order"]
    search = request.args.get("search")
    filter_val = request.args.get("filter", "all")
    show_hidden = bool(
        scope == "my"
        and _parse_bool(request.args.get("show_hidden"))
        and _real_user_id() is not None
    )
    hidden_ids = _hidden_book_ids() if show_hidden else set()

    try:
        query, effective_filter = _build_scope_query(
            scope=scope,
            search=search,
            filter_val=filter_val,
            show_hidden=show_hidden,
        )
    except BookExportRequestError as exc:
        return jsonify({"error": {"code": exc.code, "message": exc.message}}), exc.status

    query = _join_sort(query, sort_context)
    rows = (
        query.with_entities(
            db.Books.id, db.Series.id, db.Series.name, db.Books.series_index
        )
        .order_by(*order)
        .all()
    )
    entries_meta, total_books = build_grouped_entries(rows)
    page_meta = slice_grouped_entries(entries_meta, page, per_page)

    page_book_ids = []
    for entry in page_meta:
        if entry["kind"] == "book":
            page_book_ids.append(entry["book_id"])
        elif entry.get("cover_book_id") is not None:
            page_book_ids.append(entry["cover_book_id"])

    hydrated_by_id = {
        item["id"]: item
        for item in _hydrate_books(page_book_ids, scope=scope, hidden_ids=hidden_ids)
    }

    entries = []
    for entry in page_meta:
        if entry["kind"] == "series":
            cover_book = hydrated_by_id.get(entry.get("cover_book_id"))
            entries.append({
                "kind": "series",
                "series_id": entry["series_id"],
                "name": entry["name"],
                "book_count": entry["book_count"],
                "cover_book_id": entry.get("cover_book_id"),
                "cover_url": cover_book["cover_url"] if cover_book else None,
                "authors": cover_book["authors"] if cover_book else [],
            })
        else:
            book = hydrated_by_id.get(entry["book_id"])
            if book is not None:
                entries.append({"kind": "book", "book": book})

    return jsonify(_with_sort({
        "entries": entries,
        "page": page,
        "per_page": per_page,
        "total": len(entries_meta),
        "total_books": total_books,
        "library_mode": user_library.mode_for_user(current_user),
        "filter": effective_filter,
    }, sort_context))


@api_v1.route("/library/grouped/series/<int:series_id>")
@login_required_if_no_ano
def list_grouped_series_books(series_id):
    """Lazy-load all matching books in one series, ordered by series_index."""
    scope = (request.args.get("scope") or "my").strip().lower()
    if scope not in ("my", "global"):
        return jsonify({
            "error": {
                "code": "invalid_scope",
                "message": "scope must be 'my' or 'global'",
            }
        }), 400
    if scope == "global":
        denied = _require_global_browse()
        if denied is not None:
            return denied

    search = request.args.get("search")
    filter_val = request.args.get("filter", "all")
    show_hidden = bool(
        scope == "my"
        and _parse_bool(request.args.get("show_hidden"))
        and _real_user_id() is not None
    )
    hidden_ids = _hidden_book_ids() if show_hidden else set()

    try:
        query, _effective_filter = _build_scope_query(
            scope=scope,
            search=search,
            filter_val=filter_val,
            show_hidden=show_hidden,
            series_id=series_id,
        )
    except BookExportRequestError as exc:
        return jsonify({"error": {"code": exc.code, "message": exc.message}}), exc.status

    rows = (
        query.with_entities(db.Books.id)
        .order_by(
            db.Books.series_index.is_(None).asc(),
            db.Books.series_index.asc(),
            db.Books.sort.asc(),
            db.Books.id.asc(),
        )
        .all()
    )
    ordered_ids = list(dict.fromkeys(int(row[0]) for row in rows))
    items = _hydrate_books(ordered_ids, scope=scope, hidden_ids=hidden_ids)

    return jsonify({
        "series_id": series_id,
        "items": items,
        "total": len(items),
    })
