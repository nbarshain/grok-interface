# Sync widget filters across sheets

Follow-up to <issue id="11111111-2222-4333-8444-555555555555" label="ROWS-1001" href="https://linear.app/example/issue/ROWS-1001/sync-filters-between-widgets" /> after the spike.

## Context

Related: <issue id="aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee" label="ROWS-1002" href="https://linear.app/example/issue/ROWS-1002/filter-state-in-url" /> and <issue id="99999999-8888-4777-8666-555555555555" label="ROWS-1003" href="https://linear.app/example/issue/ROWS-1003/shared-filter-model" /> both touch the filter store.

The API returns `{id}` and `{ sheetId, filters }` for each widget.

See the spec at [spec doc](<https://example.com/specs/filters v2>) and the [tracker](<https://example.com/tracker>).

## Acceptance criteria

- Changing a filter in one widget updates linked widgets (<issue id="12121212-3434-4565-8787-909090909090" label="ROWS-1004" href="https://linear.app/example/issue/ROWS-1004/linked-widgets" />)
- Filters persist after reload
- **Out of scope:** cross-workbook sync

> Blocked by <issue id="abababab-cdcd-4efe-8a0a-b1b1b1b1b1b1" label="ROWS-1005" href="https://linear.app/example/issue/ROWS-1005/filter-store-refactor" />.
