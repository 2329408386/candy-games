"""Removes the codes that were never handed out or are switched off, and gives the kept ones more devices.

Kept: game accounts that are assigned (or listed in `assign`, which are marked assigned first), enabled, not archived
and not merged; teacher workbench licenses that are assigned, enabled and not archived. Everything else goes, with
what belongs only to it: keys, groups, browsers, profile, scores, plays, rooms, entitlements, workbench classes with
their students and essays. Kept on purpose: the admin log (audit), the per-browser trial records (trials, ess_trials:
a removed trial must not give that browser a new free trial) and the model cost records (ess_usage, unlinked from
deleted essays).

Run by `manage.py prune-codes` (dry run unless --apply); one transaction.
"""

import time

GAME_SITES = ("chinese", "math", "english")
# per-site tables keyed by (site, license_id)
SITE_TABLES = ("license_keys", "license_groups", "devices", "profiles", "scores", "rounds", "room_players", "pk_seats", "plays", "feedback")
# workbench tables keyed by license_id alone
TEACHER_TABLES = ("ess_quota", "ws_entitlements")


def _columns(d, table):
    return {r[1] for r in d.execute(f"PRAGMA table_info({table})")}


def prune(d, assign=(), extra_devices=2):
    """Does the work inside the caller's transaction; returns {what: count}. The caller commits or rolls back."""
    counts = {}
    now = int(time.time())
    if assign:
        marks = ",".join("?" * len(assign))
        counts["marked_assigned"] = d.execute(
            f"UPDATE accounts SET assigned_at=? WHERE assigned_at IS NULL AND id IN ({marks})", (now, *assign)
        ).rowcount
    keep_account = "enabled=1 AND archived_at IS NULL AND merged_into IS NULL AND assigned_at IS NOT NULL"
    d.execute("CREATE TEMP TABLE IF NOT EXISTS prune_accounts(id INTEGER PRIMARY KEY)")
    d.execute("CREATE TEMP TABLE IF NOT EXISTS prune_licenses(site TEXT, lid INTEGER, PRIMARY KEY(site, lid))")
    d.execute("DELETE FROM prune_accounts")
    d.execute("DELETE FROM prune_licenses")
    d.execute(f"INSERT INTO prune_accounts SELECT id FROM accounts WHERE NOT ({keep_account})")
    # an account merged into a kept one stays as the record that its old code still opens the kept account
    d.execute(
        "DELETE FROM prune_accounts WHERE id IN (SELECT a.id FROM accounts a JOIN accounts k ON k.id=a.merged_into"
        f" WHERE k.{keep_account.replace(' AND ', ' AND k.')})"
    )
    d.execute(
        "INSERT INTO prune_licenses SELECT site,license_id FROM account_licenses WHERE account_id IN (SELECT id FROM prune_accounts)"
    )
    # game licenses without an account (none are expected) are judged like accounts by their own fields
    d.execute(
        "INSERT OR IGNORE INTO prune_licenses SELECT site,id FROM licenses l WHERE site IN ('chinese','math','english')"
        " AND NOT EXISTS (SELECT 1 FROM account_licenses al WHERE al.site=l.site AND al.license_id=l.id)"
        " AND NOT (enabled=1 AND archived_at IS NULL AND assigned_at IS NOT NULL)"
    )
    d.execute(
        "INSERT OR IGNORE INTO prune_licenses SELECT 'teacher',id FROM licenses WHERE site='teacher'"
        " AND NOT (enabled=1 AND archived_at IS NULL AND assigned_at IS NOT NULL)"
    )
    counts["accounts"] = d.execute("SELECT count(*) FROM prune_accounts").fetchone()[0]
    for site, n in d.execute("SELECT site,count(*) FROM prune_licenses GROUP BY site"):
        counts[f"licenses_{site}"] = n

    gone = "(SELECT lid FROM prune_licenses WHERE site=x.site)"
    for table in SITE_TABLES:
        if not _columns(d, table) >= {"site", "license_id"}:
            continue
        counts[table] = d.execute(f"DELETE FROM {table} AS x WHERE license_id IN {gone}").rowcount
    counts["rooms"] = d.execute(f"DELETE FROM rooms AS x WHERE host IN {gone}").rowcount
    counts["classes_moved"] = 0
    teacher = "(SELECT lid FROM prune_licenses WHERE site='teacher')"
    for table in TEACHER_TABLES:
        counts[table] = d.execute(f"DELETE FROM {table} WHERE license_id IN {teacher}").rowcount

    # workbench classes of removed teachers, with their students, assignments and essays
    classes = f"(SELECT id FROM ess_classes WHERE license_id IN {teacher})"
    assignments = f"(SELECT id FROM ess_assignments WHERE class_id IN {classes})"
    subs = f"(SELECT id FROM ess_submissions WHERE assignment_id IN {assignments} OR student_id IN (SELECT id FROM ess_students WHERE class_id IN {classes}))"
    papers = f"(SELECT id FROM ess_papers WHERE assignment_id IN {assignments})"
    d.execute(f"UPDATE ess_usage SET submission_id=NULL WHERE submission_id IN {subs}")
    counts["ess_paper_items"] = d.execute(f"DELETE FROM ess_paper_items WHERE paper_id IN {papers} OR submission_id IN {subs}").rowcount
    counts["ess_papers"] = d.execute(f"DELETE FROM ess_papers WHERE id IN {papers}").rowcount
    for table in ("ess_reviews", "ess_jobs", "ess_images", "ess_solo"):
        counts[table] = d.execute(f"DELETE FROM {table} WHERE submission_id IN {subs}").rowcount
    counts["ess_submissions"] = d.execute(f"DELETE FROM ess_submissions WHERE id IN {subs}").rowcount
    counts["ess_assignments"] = d.execute(f"DELETE FROM ess_assignments WHERE id IN {assignments}").rowcount
    counts["ess_students"] = d.execute(f"DELETE FROM ess_students WHERE class_id IN {classes}").rowcount
    counts["ess_classes"] = d.execute(f"DELETE FROM ess_classes WHERE license_id IN {teacher}").rowcount

    counts["licenses"] = d.execute("DELETE FROM licenses AS x WHERE id IN (SELECT lid FROM prune_licenses WHERE site=x.site)").rowcount
    accts = "(SELECT id FROM prune_accounts)"
    for table in ("messages", "paper_attempts", "paper_draws", "account_terms", "account_devices", "account_licenses"):
        counts[table] = d.execute(f"DELETE FROM {table} WHERE account_id IN {accts}").rowcount
    counts["accounts_deleted"] = d.execute(f"DELETE FROM accounts WHERE id IN {accts}").rowcount

    if extra_devices:
        counts["devices_raised_accounts"] = d.execute(
            f"UPDATE accounts SET device_limit=min(100,device_limit+?) WHERE {keep_account}", (extra_devices,)
        ).rowcount
        counts["devices_raised_teacher"] = d.execute(
            "UPDATE licenses SET device_limit=min(100,device_limit+?) WHERE site='teacher' AND enabled=1"
            " AND archived_at IS NULL AND assigned_at IS NOT NULL",
            (extra_devices,),
        ).rowcount
    counts.pop("classes_moved")
    return {k: v for k, v in counts.items() if v}
