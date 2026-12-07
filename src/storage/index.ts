/**
 * Persistence. Tickets ST-01 (autosave), ST-02 (save slots), ST-03 (JSON import/export), ST-04 (library I/O, later).
 *
 * localStorage keys (prefix everything so other apps on github.io don't collide):
 *   cyoa:v1:adventures:index        → [{ id, title, updatedAt }]
 *   cyoa:v1:adventure:<id>          → Adventure JSON
 *   cyoa:v1:saves:<adventureId>     → [{ slotId, name, savedAt, nodeTitle }]
 *   cyoa:v1:save:<slotId>           → RunState JSON
 *   cyoa:v1:settings                → app UI prefs (last opened adventure, etc.)
 *
 * Rules:
 * - Every read goes through loadAdventure/loadSave (migrate + validate). Never trust stored JSON.
 * - Wrap every localStorage call in try/catch (private mode, quota). On QuotaExceededError show a toast and
 *   suggest exporting; never lose the in-memory copy.
 * - Autosave the editor's adventure debounced (~800 ms after the last change).
 * - Warn when total stored size > 4 MB (localStorage is ~5 MB per origin).
 * - Export: download `<slug>.adventure.json` / `<slug>.save.json` (pretty-printed, 2 spaces).
 * - Import: file picker → text → loadAdventureJson → show errors list on failure; on success, if an adventure with the
 *   same id exists ask "Replace" or "Import as copy" (copy = new id).
 * - Loading a save whose adventureHash differs from the current adventure: warn and continue; if a group's nodeId no
 *   longer exists, move it to the start node and log a system entry.
 */
export {}
