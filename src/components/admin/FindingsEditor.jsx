import { useState } from 'react';
import { ChevronDown, ChevronUp, Plus, Trash2 } from 'lucide-react';

export default function FindingsEditor({ items = [], onChange }) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');

  const addFinding = () => {
    const cleanTitle = title.trim();
    const cleanDesc = description.trim();
    if (!cleanTitle && !cleanDesc) return;
    onChange([...items, { title: cleanTitle || cleanDesc.slice(0, 80), description: cleanDesc }]);
    setTitle('');
    setDescription('');
  };

  const updateItem = (index, field, nextVal) => {
    onChange(items.map((item, idx) => (idx === index ? { ...item, [field]: nextVal } : item)));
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
    <div className="admin-structured-editor">
      <p className="admin-field-hint">
        Add concrete analytical findings backed by your dataset or dashboard report.
      </p>

      <div className="admin-structured-add-grid admin-structured-add-grid--finding">
        <div className="admin-field">
          <label htmlFor="finding-title-input">Finding Title</label>
          <input
            id="finding-title-input"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Regional Margin Concentration"
            maxLength={140}
          />
        </div>
        <div className="admin-field">
          <label htmlFor="finding-desc-input">Finding Description</label>
          <textarea
            id="finding-desc-input"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Explain the verified analytical insight observed in the data."
            maxLength={600}
          />
        </div>
        <div className="admin-structured-add-action">
          <button
            type="button"
            className="admin-btn admin-btn--secondary"
            onClick={addFinding}
            disabled={!title.trim() && !description.trim()}
          >
            <Plus size={16} aria-hidden="true" />
            Add Finding
          </button>
        </div>
      </div>

      {items.length > 0 && (
        <ul className="admin-structured-list" aria-label="Configured analytical findings">
          {items.map((finding, index) => (
            <li key={`finding-${index}`} className="admin-structured-card">
              <div className="admin-structured-card-fields admin-structured-card-fields--finding">
                <input
                  type="text"
                  aria-label={`Finding ${index + 1} title`}
                  value={finding.title}
                  onChange={(e) => updateItem(index, 'title', e.target.value)}
                  placeholder="Finding Title"
                  maxLength={140}
                />
                <textarea
                  rows={2}
                  aria-label={`Finding ${index + 1} description`}
                  value={finding.description || ''}
                  onChange={(e) => updateItem(index, 'description', e.target.value)}
                  placeholder="Finding Description"
                  maxLength={600}
                />
              </div>
              <div className="admin-feature-actions">
                <button
                  type="button"
                  className="admin-icon-btn"
                  onClick={() => moveItem(index, -1)}
                  disabled={index === 0}
                  aria-label={`Move finding ${index + 1} up`}
                >
                  <ChevronUp size={16} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="admin-icon-btn"
                  onClick={() => moveItem(index, 1)}
                  disabled={index === items.length - 1}
                  aria-label={`Move finding ${index + 1} down`}
                >
                  <ChevronDown size={16} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="admin-icon-btn admin-icon-btn--danger"
                  onClick={() => removeItem(index)}
                  aria-label={`Remove finding ${index + 1}`}
                >
                  <Trash2 size={16} aria-hidden="true" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
