import { useState } from 'react';

export default function TagListEditor({
  id,
  label,
  hint,
  items = [],
  onChange,
  placeholder = 'Add item...',
  mode = 'tags', // 'tags' | 'list'
}) {
  const [draft, setDraft] = useState('');

  const addDraftItems = () => {
    const rawEntries = mode === 'tags' ? draft.split(',') : [draft];
    const next = [...items];
    const existingKeys = new Set(next.map((item) => item.toLowerCase()));
    let added = false;

    for (const raw of rawEntries) {
      const cleaned = raw.trim();
      if (!cleaned) continue;
      const key = cleaned.toLowerCase();
      if (existingKeys.has(key)) continue;
      existingKeys.add(key);
      next.push(cleaned);
      added = true;
    }

    if (added) {
      onChange(next);
    }
    setDraft('');
  };

  const handleKeyDown = (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      addDraftItems();
    }
  };

  const removeItem = (index) => {
    onChange(items.filter((_, idx) => idx !== index));
  };

  const moveItem = (index, direction) => {
    const target = index + direction;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next);
  };

  return (
    <div className="admin-field">
      <label htmlFor={id}>{label}</label>
      {hint && <p className="admin-field-hint">{hint}</p>}

      <div className="admin-tag-input-row">
        <input
          id={id}
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={handleKeyDown}
          onBlur={addDraftItems}
          placeholder={placeholder}
        />
        <button
          type="button"
          className="admin-btn admin-btn--secondary"
          onClick={addDraftItems}
          disabled={!draft.trim()}
        >
          <i className="bx bx-plus" aria-hidden="true" />
          Add
        </button>
      </div>

      {items.length > 0 && mode === 'tags' && (
        <ul className="admin-tag-list" aria-label={label}>
          {items.map((item, index) => (
            <li key={`${item}-${index}`} className="admin-tag-chip">
              <span>{item}</span>
              <button
                type="button"
                className="admin-tag-remove"
                onClick={() => removeItem(index)}
                aria-label={`Remove ${item}`}
              >
                <i className="bx bx-x" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {items.length > 0 && mode === 'list' && (
        <ol className="admin-feature-list" aria-label={label}>
          {items.map((item, index) => (
            <li key={`${item}-${index}`} className="admin-feature-row">
              <span className="admin-feature-index">{String(index + 1).padStart(2, '0')}</span>
              <span className="admin-feature-text">{item}</span>
              <div className="admin-feature-actions">
                <button
                  type="button"
                  className="admin-icon-btn"
                  onClick={() => moveItem(index, -1)}
                  disabled={index === 0}
                  aria-label={`Move feature ${index + 1} up`}
                >
                  <i className="bx bx-chevron-up" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="admin-icon-btn"
                  onClick={() => moveItem(index, 1)}
                  disabled={index === items.length - 1}
                  aria-label={`Move feature ${index + 1} down`}
                >
                  <i className="bx bx-chevron-down" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="admin-icon-btn admin-icon-btn--danger"
                  onClick={() => removeItem(index)}
                  aria-label={`Remove feature ${index + 1}`}
                >
                  <i className="bx bx-trash" aria-hidden="true" />
                </button>
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
