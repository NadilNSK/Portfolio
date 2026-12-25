import { useState } from 'react';
import { ChevronDown, ChevronUp, Plus, Trash2 } from 'lucide-react';

export default function KeyMetricsEditor({ items = [], onChange }) {
  const [name, setName] = useState('');
  const [value, setValue] = useState('');
  const [description, setDescription] = useState('');

  const addMetric = () => {
    const cleanName = name.trim();
    const cleanValue = value.trim();
    const cleanDesc = description.trim();
    if (!cleanName || !cleanValue) return;
    onChange([...items, { name: cleanName, value: cleanValue, description: cleanDesc }]);
    setName('');
    setValue('');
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
        Add actual KPIs measured in your analysis or dashboard (only saved metrics appear on the portfolio).
      </p>

      <div className="admin-structured-add-grid admin-structured-add-grid--kpi">
        <div className="admin-field">
          <label htmlFor="kpi-name-input">KPI Name</label>
          <input
            id="kpi-name-input"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. YoY Revenue Growth"
            maxLength={90}
          />
        </div>
        <div className="admin-field">
          <label htmlFor="kpi-value-input">KPI Value</label>
          <input
            id="kpi-value-input"
            type="text"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="e.g. +18.4% or $2.4M"
            maxLength={60}
          />
        </div>
        <div className="admin-field">
          <label htmlFor="kpi-desc-input">Description (Optional)</label>
          <input
            id="kpi-desc-input"
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Short context for this KPI"
            maxLength={220}
          />
        </div>
        <div className="admin-structured-add-action">
          <button
            type="button"
            className="admin-btn admin-btn--secondary"
            onClick={addMetric}
            disabled={!name.trim() || !value.trim()}
          >
            <Plus size={16} aria-hidden="true" />
            Add KPI
          </button>
        </div>
      </div>

      {items.length > 0 && (
        <ul className="admin-structured-list" aria-label="Configured KPIs">
          {items.map((metric, index) => (
            <li key={`metric-${index}`} className="admin-structured-card">
              <div className="admin-structured-card-fields admin-structured-card-fields--kpi">
                <input
                  type="text"
                  aria-label={`KPI ${index + 1} name`}
                  value={metric.name}
                  onChange={(e) => updateItem(index, 'name', e.target.value)}
                  placeholder="KPI Name"
                  maxLength={90}
                />
                <input
                  type="text"
                  aria-label={`KPI ${index + 1} value`}
                  value={metric.value}
                  onChange={(e) => updateItem(index, 'value', e.target.value)}
                  placeholder="KPI Value"
                  maxLength={60}
                />
                <input
                  type="text"
                  aria-label={`KPI ${index + 1} description`}
                  value={metric.description || ''}
                  onChange={(e) => updateItem(index, 'description', e.target.value)}
                  placeholder="Optional description"
                  maxLength={220}
                />
              </div>
              <div className="admin-feature-actions">
                <button
                  type="button"
                  className="admin-icon-btn"
                  onClick={() => moveItem(index, -1)}
                  disabled={index === 0}
                  aria-label={`Move KPI ${index + 1} up`}
                >
                  <ChevronUp size={16} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="admin-icon-btn"
                  onClick={() => moveItem(index, 1)}
                  disabled={index === items.length - 1}
                  aria-label={`Move KPI ${index + 1} down`}
                >
                  <ChevronDown size={16} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="admin-icon-btn admin-icon-btn--danger"
                  onClick={() => removeItem(index)}
                  aria-label={`Remove KPI ${index + 1}`}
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
