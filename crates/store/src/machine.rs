//! Migration 37, apart from the list that runs it.

/// Migration 37: where each row came from, `local` (this computer) for all there was. The usage
/// tables are built again, since the machine is part of their keys: a distro's hour of a model is
/// not this computer's, and its log at `/home/me/…` is not another distro's. Adding a column
/// changes no row, so the audit log's guards stay as they are.
pub(crate) const MACHINE: &str = "
    ALTER TABLE turns ADD COLUMN machine TEXT NOT NULL DEFAULT 'local';
    ALTER TABLE audit ADD COLUMN machine TEXT NOT NULL DEFAULT 'local';
    ALTER TABLE conversations ADD COLUMN machine TEXT NOT NULL DEFAULT 'local';
    ALTER TABLE journal ADD COLUMN machine TEXT NOT NULL DEFAULT 'local';
    ALTER TABLE memory_proposals ADD COLUMN machine TEXT NOT NULL DEFAULT 'local';
    ALTER TABLE dictations ADD COLUMN machine TEXT NOT NULL DEFAULT 'local';
    CREATE TABLE usage_hours_by_machine (
        machine TEXT NOT NULL DEFAULT 'local',
        hour INTEGER NOT NULL,
        provider TEXT NOT NULL,
        model TEXT NOT NULL,
        input INTEGER NOT NULL DEFAULT 0,
        cache_read INTEGER NOT NULL DEFAULT 0,
        cache_write_5m INTEGER NOT NULL DEFAULT 0,
        cache_write_1h INTEGER NOT NULL DEFAULT 0,
        output INTEGER NOT NULL DEFAULT 0,
        reasoning INTEGER NOT NULL DEFAULT 0,
        replies INTEGER NOT NULL DEFAULT 0,
        reported_usd REAL NOT NULL DEFAULT 0,
        reported_replies INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (machine, hour, provider, model)
    );
    INSERT INTO usage_hours_by_machine (hour, provider, model, input, cache_read, cache_write_5m,
        cache_write_1h, output, reasoning, replies, reported_usd, reported_replies)
        SELECT hour, provider, model, input, cache_read, cache_write_5m, cache_write_1h, output,
            reasoning, replies, reported_usd, reported_replies FROM usage_hours;
    DROP TABLE usage_hours;
    ALTER TABLE usage_hours_by_machine RENAME TO usage_hours;
    CREATE TABLE usage_logs_by_machine (
        machine TEXT NOT NULL DEFAULT 'local',
        path TEXT NOT NULL,
        offset INTEGER NOT NULL,
        state TEXT NOT NULL DEFAULT '',
        PRIMARY KEY (machine, path)
    );
    INSERT INTO usage_logs_by_machine (path, offset, state) SELECT path, offset, state FROM usage_logs;
    DROP TABLE usage_logs;
    ALTER TABLE usage_logs_by_machine RENAME TO usage_logs;";
